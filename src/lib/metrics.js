import { parseLocal, dayKey, paceValue } from './format.js'

// ── Sport grouping ───────────────────────────────────────────────────────────
// Strava's sport_type is granular; a triathlete thinks in four buckets.
export const SPORT_GROUP = {
  Swim: 'Swim',
  Ride: 'Bike',
  VirtualRide: 'Bike',
  EBikeRide: 'Bike',
  GravelRide: 'Bike',
  MountainBikeRide: 'Bike',
  Run: 'Run',
  TrailRun: 'Run',
  VirtualRun: 'Run',
  WeightTraining: 'Strength',
  Workout: 'Strength',
  Crossfit: 'Strength',
  Yoga: 'Strength',
}
export const groupOf = (sportType) => SPORT_GROUP[sportType] ?? 'Other'

// Fixed slot order — color follows the entity, never its rank.
export const GROUPS = ['Swim', 'Bike', 'Run', 'Strength', 'Other']
export const GROUP_VAR = {
  Swim: 'var(--series-1)',
  Bike: 'var(--series-2)',
  Run: 'var(--series-3)',
  Strength: 'var(--series-4)',
  Other: 'var(--series-5)',
}
// The three disciplines that make up a triathlon, in race order.
export const TRI_GROUPS = ['Swim', 'Bike', 'Run']

// ── Load model ───────────────────────────────────────────────────────────────
// Strava's Relative Effort is the load currency. It's absent for strength work
// and for a handful of untracked swims, so those are estimated from the
// athlete's own median effort-per-minute in that discipline. Strength has no
// tracked sessions at all, so it uses a fixed low rate — strength work adds
// little cardiovascular load. Every estimated value is flagged so the UI can
// say so, and the whole model can be switched off.
const STRENGTH_RATE = 0.15 // Relative Effort per minute

export function buildLoadModel(activities) {
  const rates = {}
  for (const g of GROUPS) {
    const observed = activities
      .filter((a) => groupOf(a.sport_type) === g && a.relative_effort != null && a.moving_time_s > 60)
      .map((a) => a.relative_effort / (a.moving_time_s / 60))
      .sort((x, y) => x - y)
    rates[g] = observed.length ? observed[Math.floor(observed.length / 2)] : STRENGTH_RATE
  }
  return rates
}

export function effortOf(a, rates, { estimate = true } = {}) {
  if (a.relative_effort != null) return { value: a.relative_effort, estimated: false }
  if (!estimate) return { value: 0, estimated: false }
  const g = groupOf(a.sport_type)
  const rate = g === 'Strength' ? STRENGTH_RATE : (rates?.[g] ?? STRENGTH_RATE)
  return { value: Math.round((a.moving_time_s / 60) * rate), estimated: true }
}

// ── Enrichment ───────────────────────────────────────────────────────────────
export function enrich(activities, { estimate = true } = {}) {
  const rates = buildLoadModel(activities)
  return activities
    .map((a) => {
      const date = parseLocal(a.start_local)
      const group = groupOf(a.sport_type)
      const { value: load, estimated } = effortOf(a, rates, { estimate })
      const grade = a.distance_m > 0 ? a.elevation_gain_m / a.distance_m : 0
      return {
        ...a,
        date,
        day: dayKey(date),
        hour: date.getHours() + date.getMinutes() / 60,
        weekday: date.getDay(),
        group,
        load,
        loadEstimated: estimated,
        grade,
        // Flat-equivalent speed. Approximate, and labelled as such wherever shown.
        adjSpeed: a.avg_speed_mps ? a.avg_speed_mps * (1 + GRADE_K[group] * grade) : null,
      }
    })
    .sort((a, b) => a.date - b.date)
}
const GRADE_K = { Run: 2.5, Bike: 3.0, Swim: 0, Strength: 0, Other: 1.5 }

// ── Date helpers ─────────────────────────────────────────────────────────────
export function addDays(date, n) {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}
/** Monday-start week key. */
export function weekStart(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const shift = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - shift)
  return d
}
export function eachDay(from, to) {
  const out = []
  let d = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate())
  while (d <= end) {
    out.push(d)
    d = addDays(d, 1)
  }
  return out
}

// ── Daily & weekly series ────────────────────────────────────────────────────
export function dailySeries(acts, from, to) {
  const byDay = new Map()
  for (const a of acts) {
    if (!byDay.has(a.day)) byDay.set(a.day, [])
    byDay.get(a.day).push(a)
  }
  return eachDay(from, to).map((date) => {
    const key = dayKey(date)
    const items = byDay.get(key) ?? []
    const row = { date, key, items, load: 0, seconds: 0, distance: 0, elevation: 0, sessions: items.length }
    for (const g of GROUPS) row[g] = 0
    for (const a of items) {
      row.load += a.load
      row.seconds += a.moving_time_s
      row.distance += a.distance_m
      row.elevation += a.elevation_gain_m
      row[a.group] += a.load
    }
    return row
  })
}

export function weeklySeries(acts, from, to) {
  const days = dailySeries(acts, from, to)
  const byWeek = new Map()
  for (const d of days) {
    const ws = weekStart(d.date)
    const key = dayKey(ws)
    if (!byWeek.has(key)) {
      const row = { date: ws, key, load: 0, seconds: 0, distance: 0, elevation: 0, sessions: 0, activeDays: 0 }
      for (const g of GROUPS) row[g] = { load: 0, seconds: 0, distance: 0, sessions: 0 }
      byWeek.set(key, row)
    }
    const w = byWeek.get(key)
    w.load += d.load
    w.seconds += d.seconds
    w.distance += d.distance
    w.elevation += d.elevation
    w.sessions += d.sessions
    if (d.sessions > 0) w.activeDays += 1
    for (const a of d.items) {
      w[a.group].load += a.load
      w[a.group].seconds += a.moving_time_s
      w[a.group].distance += a.distance_m
      w[a.group].sessions += 1
    }
  }
  return [...byWeek.values()].sort((a, b) => a.date - b.date)
}

// ── Fitness / fatigue / form ─────────────────────────────────────────────────
// Standard exponentially-weighted model: fitness is a 42-day average of daily
// load, fatigue a 7-day average, form the gap between them. Warmed up over the
// full history so the first visible day isn't starting from zero.
export function fitnessSeries(dailyRows) {
  const kF = 1 - Math.exp(-1 / 42)
  const kA = 1 - Math.exp(-1 / 7)
  let ctl = 0
  let atl = 0
  return dailyRows.map((d) => {
    const form = ctl - atl // yesterday's balance, before today's session lands
    ctl += kF * (d.load - ctl)
    atl += kA * (d.load - atl)
    return { ...d, fitness: ctl, fatigue: atl, form }
  })
}

/**
 * Acute:chronic workload ratio — this week's load against the last four weeks'
 * weekly average. Widely used as a ramp-rate guardrail: roughly 0.8–1.3 is the
 * steady zone, above ~1.5 is a sharp spike.
 */
export function acwrSeries(dailyRows) {
  const loads = dailyRows.map((d) => d.load)
  return dailyRows.map((d, i) => {
    if (i < 27) return { ...d, acute: null, chronic: null, acwr: null }
    const acute = sum(loads.slice(i - 6, i + 1))
    const chronic = sum(loads.slice(i - 27, i + 1)) / 4
    return { ...d, acute, chronic, acwr: chronic > 0 ? acute / chronic : null }
  })
}
const sum = (xs) => xs.reduce((t, x) => t + x, 0)

// ── Consistency ──────────────────────────────────────────────────────────────
export function consistency(dailyRows) {
  let longest = 0
  let run = 0
  let current = 0
  let longestRest = 0
  let restRun = 0
  for (const d of dailyRows) {
    if (d.sessions > 0) {
      run += 1
      longest = Math.max(longest, run)
      restRun = 0
    } else {
      run = 0
      restRun += 1
      longestRest = Math.max(longestRest, restRun)
    }
  }
  for (let i = dailyRows.length - 1; i >= 0; i--) {
    if (dailyRows[i].sessions > 0) current += 1
    else break
  }
  const active = dailyRows.filter((d) => d.sessions > 0).length
  const doubles = dailyRows.filter((d) => d.sessions >= 2).length
  const triples = dailyRows.filter((d) => d.sessions >= 3).length

  const byWeekday = Array.from({ length: 7 }, (_, i) => ({
    weekday: i,
    sessions: 0,
    load: 0,
    seconds: 0,
    days: 0,
  }))
  for (const d of dailyRows) {
    const w = byWeekday[d.date.getDay()]
    w.sessions += d.sessions
    w.load += d.load
    w.seconds += d.seconds
    w.days += 1
  }

  return {
    totalDays: dailyRows.length,
    activeDays: active,
    restDays: dailyRows.length - active,
    rate: dailyRows.length ? active / dailyRows.length : 0,
    longestStreak: longest,
    currentStreak: current,
    longestRest,
    doubles,
    triples,
    byWeekday,
  }
}

export function timeOfDay(acts) {
  const bins = Array.from({ length: 24 }, (_, h) => {
    const row = { hour: h, count: 0 }
    for (const g of GROUPS) row[g] = 0
    return row
  })
  for (const a of acts) {
    const b = bins[Math.floor(a.hour)]
    if (!b) continue
    b.count += 1
    b[a.group] += 1
  }
  return bins
}

// ── Pace trends ──────────────────────────────────────────────────────────────
export function paceTrend(acts, group, units, { adjusted = false, minSeconds = 600 } = {}) {
  const points = acts
    .filter(
      (a) =>
        a.group === group &&
        a.distance_m > 0 &&
        a.moving_time_s >= minSeconds &&
        (adjusted ? a.adjSpeed : a.avg_speed_mps) > 0,
    )
    .map((a) => ({
      activity: a,
      x: a.date.getTime(),
      y: paceValue(adjusted ? a.adjSpeed : a.avg_speed_mps, group, units),
      distance: a.distance_m,
      grade: a.grade,
    }))
    .filter((p) => Number.isFinite(p.y))
  return { points, fit: linearFit(points) }
}

/** Least-squares line through {x,y}; returns a predictor plus an r². */
export function linearFit(points) {
  const n = points.length
  if (n < 3) return null
  const mx = sum(points.map((p) => p.x)) / n
  const my = sum(points.map((p) => p.y)) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (const p of points) {
    sxy += (p.x - mx) * (p.y - my)
    sxx += (p.x - mx) ** 2
    syy += (p.y - my) ** 2
  }
  if (sxx === 0) return null
  const slope = sxy / sxx
  const intercept = my - slope * mx
  const r2 = syy === 0 ? 0 : (sxy * sxy) / (sxx * syy)
  return {
    slope,
    intercept,
    r2,
    at: (x) => slope * x + intercept,
    /** Change across the window, in y-units (seconds or mph). */
    delta: (x0, x1) => slope * (x1 - x0),
  }
}

/** Rolling median of y over a window of N points — a robust trend companion. */
export function rollingMedian(points, window = 5) {
  return points.map((p, i) => {
    const half = Math.floor(window / 2)
    const slice = points.slice(Math.max(0, i - half), Math.min(points.length, i + half + 1))
    const ys = slice.map((q) => q.y).sort((a, b) => a - b)
    return { x: p.x, y: ys[Math.floor(ys.length / 2)] }
  })
}

/**
 * Best pace sustained at or beyond each distance benchmark, over time — the
 * "am I actually getting faster" answer that a scatter of all sessions blurs.
 */
export const BENCHMARKS = {
  Run: [
    { key: '5k+', meters: 5000 },
    { key: '10k+', meters: 10000 },
    { key: 'half+', meters: 21097 },
  ],
  Bike: [
    { key: '25mi+', meters: 40000 },
    { key: '50mi+', meters: 80000 },
    { key: '75mi+', meters: 120000 },
  ],
  Swim: [
    { key: '1km+', meters: 1000 },
    { key: '2km+', meters: 2000 },
    { key: '3km+', meters: 3000 },
  ],
}

export function benchmarkProgress(acts, group, units) {
  const marks = BENCHMARKS[group] ?? []
  return marks.map(({ key, meters }) => {
    const qualifying = acts
      .filter((a) => a.group === group && a.distance_m >= meters && a.avg_speed_mps > 0)
      .map((a) => ({ activity: a, x: a.date.getTime(), y: paceValue(a.avg_speed_mps, group, units) }))
      .filter((p) => Number.isFinite(p.y))
    const better = group === 'Bike' ? (a, b) => a > b : (a, b) => a < b
    let best = null
    const progression = qualifying.map((p) => {
      if (best == null || better(p.y, best)) best = p.y
      return { ...p, best }
    })
    return { key, meters, count: qualifying.length, points: progression, best }
  })
}

// ── Totals & percentiles ─────────────────────────────────────────────────────
export function totals(acts) {
  const t = {
    sessions: acts.length,
    seconds: 0,
    distance: 0,
    elevation: 0,
    load: 0,
    calories: 0,
    kudos: 0,
    prs: 0,
    byGroup: {},
  }
  for (const g of GROUPS) t.byGroup[g] = { sessions: 0, seconds: 0, distance: 0, elevation: 0, load: 0 }
  for (const a of acts) {
    t.seconds += a.moving_time_s
    t.distance += a.distance_m
    t.elevation += a.elevation_gain_m
    t.load += a.load
    t.calories += a.total_calories ?? 0
    t.kudos += a.kudos_count ?? 0
    t.prs += a.pr_count ?? 0
    const g = t.byGroup[a.group]
    g.sessions += 1
    g.seconds += a.moving_time_s
    g.distance += a.distance_m
    g.elevation += a.elevation_gain_m
    g.load += a.load
  }
  return t
}

/** Where a value sits among its peers, 0–1. Used for the deep-dive context bars. */
export function percentile(values, v) {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  let lo = 0
  for (const x of sorted) {
    if (x < v) lo += 1
    else break
  }
  return lo / sorted.length
}
