import { useEffect, useMemo, useState } from 'react'
import { loadActivities } from './lib/data.js'
import {
  GROUPS, GROUP_VAR, TRI_GROUPS, acwrSeries, consistency, dailySeries, enrich, fitnessSeries,
  timeOfDay, totals, weeklySeries,
} from './lib/metrics.js'
import { addDays } from './lib/metrics.js'
import { dayKey, fmtDate, fmtDistance, fmtElevation, fmtHours, fmtNumber, fmtSigned } from './lib/format.js'
import { Tooltip, useTooltip } from './components/chart-kit.jsx'
import { BalanceGauge, WeeklyStack, WeeklyTable } from './components/LoadBalance.jsx'
import { AcwrChart, FitnessFatigue, FormChart } from './components/FitnessChart.jsx'
import { BenchmarkProgress, PaceScatter } from './components/PaceTrends.jsx'
import { CalendarHeatmap, TimeOfDay, WeekdayProfile } from './components/Consistency.jsx'
import { ActivityDetail, ActivityTable } from './components/DeepDive.jsx'

const RANGES = [
  { key: '30', label: '30 days', days: 30 },
  { key: '90', label: '90 days', days: 90 },
  { key: '180', label: '6 months', days: 183 },
  { key: 'all', label: 'All', days: null },
]

export default function App() {
  const [state, setState] = useState({ status: 'loading' })
  const [range, setRange] = useState('180')
  const [active, setActive] = useState(GROUPS)
  const [units, setUnits] = useState('imperial')
  const [metric, setMetric] = useState('time')
  const [paceGroup, setPaceGroup] = useState('Run')
  const [adjusted, setAdjusted] = useState(false)
  const [theme, setTheme] = useState(null)
  const [selected, setSelected] = useState(null)
  const { tip, show, hide } = useTooltip()

  useEffect(() => {
    loadActivities()
      .then((r) => setState({ status: 'ready', ...r }))
      .catch((e) => setState({ status: 'error', message: e.message }))
  }, [])

  useEffect(() => {
    if (theme) document.documentElement.setAttribute('data-theme', theme)
    else document.documentElement.removeAttribute('data-theme')
  }, [theme])

  const all = useMemo(
    () => (state.status === 'ready' ? enrich(state.activities) : []),
    [state],
  )

  const bounds = useMemo(() => {
    if (!all.length) return null
    const last = all.at(-1).date
    const first = all[0].date
    const cfg = RANGES.find((r) => r.key === range)
    const from = cfg.days ? new Date(Math.max(first, addDays(last, -cfg.days + 1))) : first
    return { from, to: last, first }
  }, [all, range])

  // Sport filter scopes what's shown; the date range scopes everything below it.
  const scoped = useMemo(() => {
    if (!bounds) return []
    const fromKey = dayKey(bounds.from)
    const toKey = dayKey(bounds.to)
    return all.filter((a) => a.day >= fromKey && a.day <= toKey && active.includes(a.group))
  }, [all, bounds, active])

  // Fitness is a 42-day average, so it warms up over the FULL history and is
  // only then sliced to the visible window — otherwise day one reads as zero.
  const fitnessRows = useMemo(() => {
    if (!bounds) return []
    const full = dailySeries(all.filter((a) => active.includes(a.group)), bounds.first, bounds.to)
    const withFitness = acwrSeries(fitnessSeries(full))
    const fromKey = dayKey(bounds.from)
    return withFitness.filter((d) => d.key >= fromKey)
  }, [all, bounds, active])

  const days = useMemo(
    () => (bounds ? dailySeries(scoped, bounds.from, bounds.to) : []),
    [scoped, bounds],
  )
  const weeks = useMemo(
    () => (bounds ? weeklySeries(scoped, bounds.from, bounds.to) : []),
    [scoped, bounds],
  )
  const t = useMemo(() => totals(scoped), [scoped])
  const cons = useMemo(() => consistency(days), [days])
  const tod = useMemo(() => timeOfDay(scoped), [scoped])

  // Previous equal-length window, for the deltas on the stat tiles. Only shown
  // when that window is actually covered by the history — otherwise the
  // comparison is against a period that mostly predates the data and every
  // delta reads as a meaningless four-digit increase.
  const prev = useMemo(() => {
    if (!bounds) return null
    const len = days.length
    const prevTo = addDays(bounds.from, -1)
    const prevFrom = addDays(prevTo, -len + 1)
    const covered = prevFrom >= new Date(bounds.first.getFullYear(), bounds.first.getMonth(), bounds.first.getDate())
    if (!covered) return null
    const fk = dayKey(prevFrom)
    const tk = dayKey(prevTo)
    const sub = all.filter((a) => a.day >= fk && a.day <= tk && active.includes(a.group))
    return sub.length ? totals(sub) : null
  }, [all, bounds, days.length, active])

  if (state.status === 'loading') return <div className="loading">Loading your training history…</div>
  if (state.status === 'error') return <div className="loading">Couldn't load activities: {state.message}</div>
  if (!all.length) return <div className="loading">No activities found.</div>

  const latest = fitnessRows.at(-1)
  const toggleGroup = (g) =>
    setActive((cur) => (cur.includes(g) ? (cur.length > 1 ? cur.filter((x) => x !== g) : cur) : [...cur, g]))

  const pct = (now, before) => (before > 0 ? ((now - before) / before) * 100 : null)

  return (
    <div className="shell">
      <Tooltip tip={tip} />

      <header className="masthead">
        <div>
          <h1>Training dashboard</h1>
          <p className="sub">
            {all.length} activities · {fmtDate(all[0].date)} – {fmtDate(all.at(-1).date)}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className={`source-pill${state.source === 'supabase' ? '' : ' is-snapshot'}`}>
            <span className="dot" />
            {state.source === 'supabase' ? 'Live from Supabase' : 'Local snapshot'}
          </span>
          <button
            className="icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle colour theme"
          >
            {theme === 'dark' ? '☾' : '☀'}
          </button>
        </div>
      </header>

      {state.warning ? <p className="footnote" style={{ marginBottom: 12 }}>{state.warning}</p> : null}

      {/* One filter row, above everything it scopes. */}
      <div className="filters">
        <span className="label">Range</span>
        <div className="seg">
          {RANGES.map((r) => (
            <button key={r.key} aria-pressed={range === r.key} onClick={() => setRange(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
        <span className="divider" />
        {GROUPS.map((g) => (
          <button
            key={g}
            className="chip"
            aria-pressed={active.includes(g)}
            style={{ '--chip-color': GROUP_VAR[g] }}
            onClick={() => toggleGroup(g)}
          >
            <span className="swatch" />
            {g}
          </button>
        ))}
        <span className="divider" />
        <div className="seg">
          <button aria-pressed={units === 'imperial'} onClick={() => setUnits('imperial')}>mi</button>
          <button aria-pressed={units === 'metric'} onClick={() => setUnits('metric')}>km</button>
        </div>
      </div>

      {/* ── Overview ─────────────────────────────────────────────────────── */}
      <div className="tiles" style={{ marginBottom: 16 }}>
        <Tile
          k="Training time"
          v={fmtHours(t.seconds, 0).replace('h', '')}
          unit="h"
          d={prev ? pct(t.seconds, prev.seconds) : null}
          suffix="vs previous period"
          plain={prev ? null : `${(t.seconds / 3600 / Math.max(1, weeks.length)).toFixed(1)}h per week`}
        />
        <Tile
          k="Sessions"
          v={fmtNumber(t.sessions)}
          d={prev ? pct(t.sessions, prev.sessions) : null}
          suffix="vs previous period"
          plain={prev ? null : `${(t.sessions / Math.max(1, weeks.length)).toFixed(1)} per week`}
        />
        <Tile
          k="Distance"
          v={fmtDistance(t.distance, units, 0).split(' ')[0]}
          unit={units === 'imperial' ? 'mi' : 'km'}
          d={prev ? pct(t.distance, prev.distance) : null}
          suffix="vs previous period"
          plain={prev ? null : `${fmtDistance(t.distance / Math.max(1, weeks.length), units, 0)} per week`}
        />
        <Tile
          k="Elevation"
          v={fmtElevation(t.elevation, units).split(' ')[0]}
          unit={units === 'imperial' ? 'ft' : 'm'}
          plain={`${fmtElevation(t.elevation / Math.max(1, weeks.length), units)} per week`}
        />
        <Tile
          k="Fitness"
          v={latest ? fmtNumber(latest.fitness, 0) : '—'}
          d={latest ? latest.form : null}
          suffix={latest && latest.form >= 0 ? 'form — fresh' : 'form — fatigued'}
          rawDelta
        />
        <Tile k="Consistency" v={`${Math.round(cons.rate * 100)}`} unit="%" plain={`${cons.activeDays} of ${cons.totalDays} days`} />
      </div>

      {/* ── Load balance ─────────────────────────────────────────────────── */}
      <h2 className="section-title">Triathlon load balance</h2>
      <div className="grid">
        <section className="card span-8">
          <header className="head-row">
            <div>
              <h2>Weekly volume by discipline</h2>
              <p className="note">Stacked to show the whole week; hover for the split.</p>
            </div>
            <div className="seg">
              <button aria-pressed={metric === 'time'} onClick={() => setMetric('time')}>Hours</button>
              <button aria-pressed={metric === 'load'} onClick={() => setMetric('load')}>Effort</button>
            </div>
          </header>
          <WeeklyStack weeks={weeks} activeGroups={active} metric={metric} onTip={show} onHide={hide} />
          <WeeklyTable weeks={weeks} activeGroups={active} units={units} />
        </section>

        <section className="card span-4">
          <header>
            <h2>Discipline balance</h2>
            <p className="note">Where your time actually goes vs. a 70.3 split.</p>
          </header>
          <BalanceGauge totals={t} units={units} />
        </section>

        <section className="card span-7">
          <header>
            <h2>Fitness &amp; fatigue</h2>
            <p className="note">42-day and 7-day exponential averages of daily effort.</p>
          </header>
          <FitnessFatigue rows={fitnessRows} onTip={show} onHide={hide} />
        </section>

        <section className="card span-5">
          <header>
            <h2>Form</h2>
            <p className="note">Fitness minus fatigue — above zero is fresh.</p>
          </header>
          <FormChart rows={fitnessRows} onTip={show} onHide={hide} />
        </section>

        <section className="card span-12">
          <header>
            <h2>Ramp rate</h2>
            <p className="note">Acute:chronic workload ratio — how fast the load is climbing.</p>
          </header>
          <AcwrChart rows={fitnessRows} onTip={show} onHide={hide} />
        </section>
      </div>

      {/* ── Pace trends ──────────────────────────────────────────────────── */}
      <h2 className="section-title">Pace &amp; speed trends</h2>
      <div className="grid">
        <section className="card span-12" style={{ paddingBottom: 6 }}>
          <div className="head-row">
            <div className="seg">
              {TRI_GROUPS.map((g) => (
                <button key={g} aria-pressed={paceGroup === g} onClick={() => setPaceGroup(g)}>
                  {g}
                </button>
              ))}
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={adjusted} onChange={(e) => setAdjusted(e.target.checked)} />
              Adjust for elevation
            </label>
          </div>
        </section>

        <section className="card span-7">
          <header>
            <h2>{paceGroup} pace over time</h2>
            <p className="note">Every session, with a fitted trend and a rolling median.</p>
          </header>
          <PaceScatter
            acts={scoped}
            group={paceGroup}
            units={units}
            adjusted={adjusted}
            onTip={show}
            onHide={hide}
            onSelect={setSelected}
          />
        </section>

        <section className="card span-5">
          <header>
            <h2>Personal bests by distance</h2>
            <p className="note">Best pace held at each benchmark, as it improved.</p>
          </header>
          <BenchmarkProgress acts={scoped} group={paceGroup} units={units} onTip={show} onHide={hide} />
        </section>
      </div>

      {/* ── Consistency ──────────────────────────────────────────────────── */}
      <h2 className="section-title">Consistency &amp; recovery</h2>
      <div className="tiles" style={{ marginBottom: 16 }}>
        <Tile k="Current streak" v={cons.currentStreak} unit="d" plain={`longest ${cons.longestStreak} days`} />
        <Tile k="Rest days" v={cons.restDays} plain={`longest break ${cons.longestRest} day${cons.longestRest === 1 ? '' : 's'}`} />
        <Tile k="Double days" v={cons.doubles} plain={`${cons.triples} with three or more`} />
        <Tile k="Sessions / week" v={(t.sessions / Math.max(1, weeks.length)).toFixed(1)} plain={`${weeks.length} weeks in range`} />
      </div>
      <div className="grid">
        <section className="card span-12">
          <header>
            <h2>Training calendar</h2>
            <p className="note">Each square is a day; click one to open that session.</p>
          </header>
          <CalendarHeatmap
            days={days}
            onTip={show}
            onHide={hide}
            onSelectDay={(d) => d.items[0] && setSelected(d.items[0])}
          />
        </section>

        <section className="card span-6">
          <header>
            <h2>By day of week</h2>
            <p className="note">Total training time in each weekday slot.</p>
          </header>
          <WeekdayProfile byWeekday={cons.byWeekday} onTip={show} onHide={hide} />
        </section>

        <section className="card span-6">
          <header>
            <h2>Session start times</h2>
            <p className="note">Two humps means you're doubling most days.</p>
          </header>
          <TimeOfDay bins={tod} activeGroups={active} onTip={show} onHide={hide} />
        </section>
      </div>

      {/* ── Deep dive ────────────────────────────────────────────────────── */}
      <h2 className="section-title">Every session</h2>
      <div className="grid">
        <section className="card span-7">
          <header>
            <h2>Activities</h2>
            <p className="note">Sort any column; click a row for the full record.</p>
          </header>
          <ActivityTable acts={scoped} units={units} selected={selected} onSelect={setSelected} />
        </section>

        <section className="card span-5">
          <header>
            <h2>Detail</h2>
            <p className="note">Every metric placed against your same-sport sessions.</p>
          </header>
          <ActivityDetail activity={selected} acts={scoped} units={units} />
        </section>
      </div>

      <p className="footnote" style={{ marginTop: 24 }}>
        Effort uses Strava's Relative Effort where available. Strength sessions and a few untracked swims
        have no Relative Effort, so theirs is estimated from duration at your own median effort-per-minute
        for that discipline and marked “est.”. Elevation-adjusted paces are approximations.
      </p>
    </div>
  )
}

function Tile({ k, v, unit, d, suffix, plain, rawDelta }) {
  const dir = d == null ? null : d > 0 ? 'up' : d < 0 ? 'down' : null
  return (
    <div className="tile">
      <div className="k">{k}</div>
      <div className="v">
        {v}
        {unit ? <small>{unit}</small> : null}
      </div>
      {plain ? <div className="d">{plain}</div> : null}
      {d != null ? (
        <div className={`d ${dir ?? ''}`}>
          {rawDelta ? fmtSigned(d, 0) : fmtSigned(d, 0, '%')} {suffix}
        </div>
      ) : null}
    </div>
  )
}
