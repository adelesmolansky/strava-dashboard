/**
 * Checks the analytics pipeline against the real snapshot and against numbers
 * recomputed independently from the raw Strava payload. Run: node scripts/verify.mjs
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  GROUPS, acwrSeries, benchmarkProgress, consistency, dailySeries, enrich, fitnessSeries,
  groupOf, linearFit, percentile, timeOfDay, totals, weekStart, weeklySeries,
} from '../src/lib/metrics.js'
import {
  M_PER_MI, distance, fmtDuration, fmtPace, parseLocal, paceValue,
} from '../src/lib/format.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rawSnapshot = JSON.parse(readFileSync(resolve(root, 'data/activities.json'), 'utf8'))
const rows = JSON.parse(readFileSync(resolve(root, 'public/activities.json'), 'utf8'))

let pass = 0
let fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}`) }
  else { fail++; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`) }
}
const approx = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b))

console.log('\n── normalization ──')
check('every raw activity survives normalization', rows.length === rawSnapshot.length,
  `${rows.length} vs ${rawSnapshot.length}`)
check('ids are unique', new Set(rows.map((r) => r.id)).size === rows.length)
check('rows are chronological', rows.every((r, i) => i === 0 || rows[i - 1].start_local <= r.start_local))

// Independently re-sum straight from the raw payload
const rawTotals = rawSnapshot.reduce(
  (t, a) => {
    const s = a.summary ?? {}
    t.distance += s.distance ?? 0
    t.moving += s.moving_time ?? 0
    t.elev += s.elevation_gain ?? 0
    t.effort += s.relative_effort ?? 0
    return t
  },
  { distance: 0, moving: 0, elev: 0, effort: 0 },
)
const normTotals = rows.reduce(
  (t, r) => {
    t.distance += r.distance_m
    t.moving += r.moving_time_s
    t.elev += r.elevation_gain_m
    t.effort += r.relative_effort ?? 0
    return t
  },
  { distance: 0, moving: 0, elev: 0, effort: 0 },
)
check('distance total matches raw', approx(rawTotals.distance, normTotals.distance, 1e-9),
  `${rawTotals.distance} vs ${normTotals.distance}`)
check('moving time total matches raw', Math.abs(rawTotals.moving - normTotals.moving) <= rows.length,
  `${rawTotals.moving} vs ${normTotals.moving}`)
check('elevation total matches raw', approx(rawTotals.elev, normTotals.elev, 1e-9))
check('relative effort total matches raw', rawTotals.effort === normTotals.effort)

console.log('\n── enrichment & load model ──')
const acts = enrich(rows)
check('enrich preserves count', acts.length === rows.length)
check('every activity gets a group', acts.every((a) => GROUPS.includes(a.group)))
check('tracked efforts pass through untouched',
  acts.filter((a) => a.relative_effort != null).every((a) => a.load === a.relative_effort && !a.loadEstimated))
const estimated = acts.filter((a) => a.loadEstimated)
check('untracked sessions are all flagged estimated',
  estimated.length === rows.filter((r) => r.relative_effort == null).length,
  `${estimated.length} flagged`)
check('estimated loads are non-negative and finite',
  estimated.every((a) => Number.isFinite(a.load) && a.load >= 0))
check('estimated strength load stays modest (<25% of total)',
  estimated.reduce((t, a) => t + a.load, 0) / acts.reduce((t, a) => t + a.load, 0) < 0.25,
  `${((estimated.reduce((t, a) => t + a.load, 0) / acts.reduce((t, a) => t + a.load, 0)) * 100).toFixed(1)}%`)
check('load model off ⇒ untracked contribute zero',
  enrich(rows, { estimate: false }).filter((a) => a.relative_effort == null).every((a) => a.load === 0))

console.log('\n── date handling ──')
const sample = acts.find((a) => a.start_local.includes('T07:'))
check('start times are read as wall clock, not shifted',
  sample.date.getHours() === Number(sample.start_local.slice(11, 13)),
  `${sample.start_local} → ${sample.date.getHours()}h`)
const someMonday = weekStart(parseLocal('2026-08-13T07:00:00'))
check('weeks start on Monday', someMonday.getDay() === 1 && someMonday.getDate() === 10,
  someMonday.toDateString())

console.log('\n── daily & weekly aggregation ──')
const from = acts[0].date
const to = acts.at(-1).date
const days = dailySeries(acts, from, to)
const weeks = weeklySeries(acts, from, to)
check('daily series covers every calendar day', days.length === Math.round((new Date(to.getFullYear(), to.getMonth(), to.getDate()) - new Date(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000) + 1)
check('daily sessions sum to activity count', days.reduce((t, d) => t + d.sessions, 0) === acts.length)
check('daily seconds sum to total moving time',
  days.reduce((t, d) => t + d.seconds, 0) === acts.reduce((t, a) => t + a.moving_time_s, 0))
check('per-group daily loads sum to the daily load',
  days.every((d) => approx(GROUPS.reduce((t, g) => t + d[g], 0), d.load, 1e-9)))
check('weekly sessions sum to activity count', weeks.reduce((t, w) => t + w.sessions, 0) === acts.length)
check('weekly seconds sum to total moving time',
  weeks.reduce((t, w) => t + w.seconds, 0) === acts.reduce((t, a) => t + a.moving_time_s, 0))
check('per-group weekly seconds sum to the weekly total',
  weeks.every((w) => approx(GROUPS.reduce((t, g) => t + w[g].seconds, 0), w.seconds, 1e-9)))
check('active days never exceed 7', weeks.every((w) => w.activeDays <= 7))

console.log('\n── fitness / fatigue / form ──')
const fit = fitnessSeries(days)
check('fitness and fatigue stay finite and non-negative',
  fit.every((d) => Number.isFinite(d.fitness) && d.fitness >= 0 && Number.isFinite(d.fatigue) && d.fatigue >= 0))
check('form equals the fitness/fatigue gap before the day lands',
  fit.every((d, i) => i === 0 ? approx(d.form, 0, 1e-9) : approx(d.form, fit[i - 1].fitness - fit[i - 1].fatigue, 1e-9)))
// A flat load of L for a long time must converge to fitness = fatigue = L.
const flat = fitnessSeries(Array.from({ length: 400 }, (_, i) => ({ date: new Date(2026, 0, 1 + i), load: 50, sessions: 1 })))
check('constant load converges to that load', approx(flat.at(-1).fitness, 50, 0.01) && approx(flat.at(-1).fatigue, 50, 0.001),
  `fitness ${flat.at(-1).fitness.toFixed(3)}, fatigue ${flat.at(-1).fatigue.toFixed(3)}`)
check('fatigue responds faster than fitness to a spike', (() => {
  const s = fitnessSeries([...Array.from({ length: 50 }, () => ({ load: 0 })), { load: 200 }, { load: 0 }])
  return s.at(-1).fatigue > s.at(-1).fitness
})())

const acwr = acwrSeries(fit)
check('acwr is null for the first 27 days', acwr.slice(0, 27).every((d) => d.acwr === null))
check('acwr is finite once warmed up', acwr.slice(27).every((d) => d.acwr === null || Number.isFinite(d.acwr)))
check('acwr equals 7-day sum over the 28-day weekly average', (() => {
  const i = 60
  const loads = fit.map((d) => d.load)
  const a = loads.slice(i - 6, i + 1).reduce((t, x) => t + x, 0)
  const c = loads.slice(i - 27, i + 1).reduce((t, x) => t + x, 0) / 4
  return approx(acwr[i].acwr, a / c, 1e-9)
})())

console.log('\n── consistency ──')
const cons = consistency(days)
check('active + rest = total days', cons.activeDays + cons.restDays === cons.totalDays)
check('active days match distinct days with sessions',
  cons.activeDays === new Set(acts.map((a) => a.day)).size)
check('streak never exceeds the window', cons.longestStreak <= cons.totalDays)
check('weekday buckets sum to all sessions',
  cons.byWeekday.reduce((t, w) => t + w.sessions, 0) === acts.length)
check('doubles ≥ triples', cons.doubles >= cons.triples)
check('time-of-day bins sum to all sessions',
  timeOfDay(acts).reduce((t, b) => t + b.count, 0) === acts.length)

console.log('\n── pace maths ──')
// 8:00/mi = 3.3528 m/s
check('run pace converts to min/mile', approx(paceValue(M_PER_MI / 480, 'Run', 'imperial'), 480, 1e-9))
check('bike speed converts to mph', approx(paceValue(M_PER_MI / 3600, 'Bike', 'imperial'), 1, 1e-9))
check('swim pace converts to min/100yd', approx(paceValue(0.9144, 'Swim', 'imperial'), 100, 1e-9))
check('metric run pace converts to min/km', approx(paceValue(1000 / 300, 'Run', 'metric'), 300, 1e-9))
const halfMarathon = acts.find((a) => a.name.includes('SF half marathon'))
check('known race formats correctly',
  fmtPace(halfMarathon.avg_speed_mps, 'Run', 'imperial') === '7:29/mi',
  fmtPace(halfMarathon.avg_speed_mps, 'Run', 'imperial'))
check('known race distance formats correctly',
  distance(halfMarathon.distance_m, 'imperial').toFixed(2) === '13.20',
  distance(halfMarathon.distance_m, 'imperial').toFixed(2))
check('known race duration formats correctly',
  fmtDuration(halfMarathon.moving_time_s, 'clock') === '1:38:52',
  fmtDuration(halfMarathon.moving_time_s, 'clock'))
check('elevation adjustment only ever makes a hilly session look faster',
  acts.filter((a) => a.avg_speed_mps > 0).every((a) => a.adjSpeed >= a.avg_speed_mps - 1e-9))

console.log('\n── trend fitting ──')
const perfect = Array.from({ length: 10 }, (_, i) => ({ x: i, y: 2 * i + 3 }))
const lf = linearFit(perfect)
check('recovers a known slope and intercept', approx(lf.slope, 2, 1e-9) && approx(lf.intercept, 3, 1e-9))
check('r² is 1 for a perfect line', approx(lf.r2, 1, 1e-9))
check('flat data yields zero slope', approx(linearFit(perfect.map((p) => ({ x: p.x, y: 5 }))).slope, 0, 1e-9))
check('too few points yields no fit', linearFit([{ x: 0, y: 0 }, { x: 1, y: 1 }]) === null)

console.log('\n── benchmarks ──')
for (const g of ['Run', 'Bike', 'Swim']) {
  const marks = benchmarkProgress(acts, g, 'imperial')
  const better = g === 'Bike' ? (a, b) => a >= b : (a, b) => a <= b
  check(`${g} best-pace progression is monotonic`,
    marks.every((m) => m.points.every((p, i) => i === 0 || better(p.best, m.points[i - 1].best))))
  check(`${g} qualifying sessions all clear the distance floor`,
    marks.every((m) => m.points.every((p) => p.activity.distance_m >= m.meters)))
}

console.log('\n── totals & percentiles ──')
const t = totals(acts)
check('totals match a direct sum', t.sessions === acts.length &&
  approx(t.distance, acts.reduce((s, a) => s + a.distance_m, 0), 1e-9))
check('group totals sum to the whole',
  approx(GROUPS.reduce((s, g) => s + t.byGroup[g].seconds, 0), t.seconds, 1e-9))
check('percentile of the max is 1', percentile([1, 2, 3, 4], 5) === 1)
check('percentile of the min is 0', percentile([1, 2, 3, 4], 0) === 0)
check('percentile is monotonic', percentile([1, 2, 3, 4], 3) > percentile([1, 2, 3, 4], 2))

console.log('\n── sanity against Strava\'s own numbers ──')
const rides = acts.filter((a) => a.group === 'Bike')
const runs = acts.filter((a) => a.group === 'Run')
const swims = acts.filter((a) => a.group === 'Swim')
console.log(`  ${acts.length} activities · ${(t.seconds / 3600).toFixed(0)}h · ${distance(t.distance, 'imperial').toFixed(0)} mi · ${(t.elevation / 0.3048).toFixed(0)} ft`)
console.log(`  bike ${rides.length} · run ${runs.length} · swim ${swims.length} · strength ${acts.filter((a) => a.group === 'Strength').length}`)
console.log(`  longest ride ${distance(Math.max(...rides.map((a) => a.distance_m)), 'imperial').toFixed(1)} mi`)
console.log(`  longest run  ${distance(Math.max(...runs.map((a) => a.distance_m)), 'imperial').toFixed(1)} mi`)
console.log(`  longest swim ${Math.max(...swims.map((a) => a.distance_m)).toFixed(0)} m`)
console.log(`  fitness now  ${fit.at(-1).fitness.toFixed(1)} · fatigue ${fit.at(-1).fatigue.toFixed(1)} · form ${fit.at(-1).form.toFixed(1)}`)
console.log(`  consistency  ${cons.activeDays}/${cons.totalDays} days · longest streak ${cons.longestStreak} · doubles ${cons.doubles}`)

console.log(`\n${fail === 0 ? 'ALL PASS' : 'FAILURES'} — ${pass} passed, ${fail} failed\n`)
process.exit(fail === 0 ? 0 : 1)
