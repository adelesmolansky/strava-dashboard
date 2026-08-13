import { useMemo, useRef } from 'react'
import { Legend, TipRow, XAxis, YAxis, barPath, linearScale, niceTicks, segPath, useWidth } from './chart-kit.jsx'
import { GROUPS, GROUP_VAR, weekStart } from '../lib/metrics.js'
import { MONTH_NAMES, WEEKDAYS, fmtDate, fmtDuration, fmtHours, fmtNumber } from '../lib/format.js'

// Sequential ramp — one hue, light→dark. Zero is the surface, not a ramp step.
const BINS = ['var(--seq-100)', 'var(--seq-200)', 'var(--seq-400)', 'var(--seq-500)', 'var(--seq-700)']

/** Daily load as a calendar. Rows are weekdays, columns are weeks. */
export function CalendarHeatmap({ days, onTip, onHide, onSelectDay }) {
  const [ref, width] = useWidth()
  const CELL = 13
  const GAP = 3
  const LEFT = 30
  const TOP = 18

  const { weeks, thresholds } = useMemo(() => {
    const loads = days.filter((d) => d.load > 0).map((d) => d.load).sort((a, b) => a - b)
    const q = (p) => loads[Math.min(loads.length - 1, Math.floor(loads.length * p))] ?? 0
    const cols = new Map()
    for (const d of days) {
      const key = weekStart(d.date).getTime()
      if (!cols.has(key)) cols.set(key, new Array(7).fill(null))
      cols.get(key)[(d.date.getDay() + 6) % 7] = d
    }
    return {
      weeks: [...cols.entries()].sort((a, b) => a[0] - b[0]),
      thresholds: [q(0.2), q(0.4), q(0.6), q(0.8)],
    }
  }, [days])

  const binOf = (load) => {
    if (load <= 0) return null
    for (let i = 0; i < thresholds.length; i++) if (load <= thresholds[i]) return BINS[i]
    return BINS[4]
  }

  const gridW = LEFT + weeks.length * (CELL + GAP)
  const height = TOP + 7 * (CELL + GAP) + 4
  const scale = Math.min(1, (width || gridW) / gridW)

  // Month labels at the first week of each month
  const monthTicks = weeks
    .map(([t], i) => ({ i, date: new Date(t) }))
    .filter(({ date }, idx, arr) => idx === 0 || date.getMonth() !== arr[idx - 1].date.getMonth())

  return (
    <div ref={ref} style={{ overflowX: 'auto' }}>
      <svg width={gridW * scale} height={height * scale} viewBox={`0 0 ${gridW} ${height}`} role="img" aria-label="Daily training load calendar">
        {monthTicks.map(({ i, date }) => (
          <text key={i} className="tick" x={LEFT + i * (CELL + GAP)} y={11} textAnchor="start">
            {MONTH_NAMES[date.getMonth()]}
          </text>
        ))}
        {[0, 2, 4, 6].map((r) => (
          <text key={r} className="tick" x={LEFT - 7} y={TOP + r * (CELL + GAP) + CELL / 2} dy="0.32em" textAnchor="end">
            {WEEKDAYS[(r + 1) % 7]}
          </text>
        ))}
        {weeks.map(([t, col], ci) =>
          col.map((d, ri) => {
            if (!d) return null
            const fill = binOf(d.load)
            return (
              <rect
                key={`${ci}-${ri}`}
                x={LEFT + ci * (CELL + GAP)}
                y={TOP + ri * (CELL + GAP)}
                width={CELL}
                height={CELL}
                rx="3"
                fill={fill ?? 'var(--page)'}
                stroke={fill ? 'none' : 'var(--grid)'}
                strokeWidth="1"
                style={{ cursor: d.sessions ? 'pointer' : 'default' }}
                onClick={() => d.sessions && onSelectDay?.(d)}
                onPointerEnter={(evt) =>
                  onTip(
                    <>
                      <div className="title">{fmtDate(d.date, 'long')}</div>
                      {d.sessions === 0 ? (
                        <div className="t" style={{ marginBottom: 0 }}>Rest day</div>
                      ) : (
                        <>
                          <TipRow color="var(--seq-500)" name="Load" value={Math.round(d.load)} />
                          <TipRow name="Time" value={fmtDuration(d.seconds)} />
                          {d.items.map((a) => (
                            <TipRow key={a.id} color={GROUP_VAR[a.group]} name={a.name} value={fmtDuration(a.moving_time_s)} />
                          ))}
                        </>
                      )}
                    </>,
                    evt,
                  )
                }
                onPointerLeave={onHide}
              />
            )
          }),
        )}
      </svg>
      <div className="legend" style={{ alignItems: 'center' }}>
        <span className="item">Lighter</span>
        <span className="item" style={{ gap: 3 }}>
          <span className="rect" style={{ background: 'var(--page)', border: '1px solid var(--grid)' }} />
          {BINS.map((b) => (
            <span key={b} className="rect" style={{ background: b }} />
          ))}
        </span>
        <span className="item">Harder</span>
        <span className="item" style={{ marginLeft: 8, color: 'var(--text-muted)' }}>
          Shade = daily relative effort, binned by quintile
        </span>
      </div>
    </div>
  )
}

/** Sessions and hours by day of week — where the training week actually sits. */
export function WeekdayProfile({ byWeekday, onTip, onHide }) {
  const [ref, width] = useWidth()
  const height = 190
  const M = { top: 12, right: 14, bottom: 26, left: 40 }
  const iw = Math.max(10, width - M.left - M.right)
  const ih = height - M.top - M.bottom

  const order = [1, 2, 3, 4, 5, 6, 0] // Monday first
  const rows = order.map((i) => byWeekday[i])
  const maxY = Math.max(1, ...rows.map((r) => r.seconds / 3600))
  const y = linearScale([0, maxY * 1.1], [ih, 0])
  const bandW = iw / 7
  const barW = Math.max(6, bandW - 8)
  const peak = rows.reduce((b, r, i) => (r.seconds > rows[b].seconds ? i : b), 0)

  return (
    <div ref={ref}>
      <svg width={width} height={height} onPointerLeave={onHide} role="img" aria-label="Training hours by day of week">
        <g transform={`translate(${M.left},${M.top})`}>
          <YAxis scale={y} ticks={niceTicks(0, maxY * 1.1, 3)} iw={iw} format={(v) => `${fmtNumber(v, 0)}h`} />
          {rows.map((r, i) => {
            const h = ih - y(r.seconds / 3600)
            return (
              <g key={i}>
                <path d={barPath(i * bandW + (bandW - barW) / 2, y(r.seconds / 3600), barW, h)} fill="var(--series-1)" />
                <rect
                  className="hit"
                  x={i * bandW}
                  y={0}
                  width={bandW}
                  height={ih}
                  onPointerEnter={(evt) =>
                    onTip(
                      <>
                        <div className="title">{WEEKDAYS[order[i]]}</div>
                        <TipRow color="var(--series-1)" name="Total time" value={fmtHours(r.seconds)} />
                        <TipRow name="Sessions" value={r.sessions} />
                        <TipRow name="Avg per week" value={`${(r.sessions / Math.max(1, r.days)).toFixed(1)} sessions`} />
                      </>,
                      evt,
                    )
                  }
                />
                {i === peak ? (
                  <text className="mark-label" x={i * bandW + bandW / 2} y={y(r.seconds / 3600) - 7} textAnchor="middle">
                    {fmtHours(r.seconds, 0)}
                  </text>
                ) : null}
                <text className="tick" x={i * bandW + bandW / 2} y={ih + 16} textAnchor="middle">
                  {WEEKDAYS[order[i]].slice(0, 1)}
                </text>
              </g>
            )
          })}
          <line className="axis-line" x1={0} x2={iw} y1={ih} y2={ih} />
        </g>
      </svg>
    </div>
  )
}

/** When sessions start, by discipline — the doubles show up as two humps. */
export function TimeOfDay({ bins, activeGroups, onTip, onHide }) {
  const [ref, width] = useWidth()
  const height = 190
  const M = { top: 12, right: 14, bottom: 26, left: 34 }
  const iw = Math.max(10, width - M.left - M.right)
  const ih = height - M.top - M.bottom
  const groups = GROUPS.filter((g) => activeGroups.includes(g))

  const totalOf = (b) => groups.reduce((t, g) => t + b[g], 0)
  const maxY = Math.max(1, ...bins.map(totalOf))
  const y = linearScale([0, maxY * 1.1], [ih, 0])
  const bandW = iw / 24
  const barW = Math.max(4, bandW - 3)

  return (
    <div ref={ref}>
      <svg width={width} height={height} onPointerLeave={onHide} role="img" aria-label="Session start times by discipline">
        <g transform={`translate(${M.left},${M.top})`}>
          <YAxis scale={y} ticks={niceTicks(0, maxY * 1.1, 3)} iw={iw} format={(v) => fmtNumber(v, 0)} />
          {bins.map((b, h) => {
            let acc = 0
            const stack = groups.map((g) => ({ g, v: b[g] })).filter((s) => s.v > 0)
            return (
              <g key={h}>
                {stack.map((s, si) => {
                  const y1 = y(acc)
                  acc += s.v
                  const y0 = y(acc)
                  const hh = Math.max(0, y1 - y0 - (si < stack.length - 1 ? 2 : 0))
                  return <path key={s.g} d={segPath(h * bandW + (bandW - barW) / 2, y0, barW, hh, si === stack.length - 1)} fill={GROUP_VAR[s.g]} />
                })}
                <rect
                  className="hit"
                  x={h * bandW}
                  y={0}
                  width={bandW}
                  height={ih}
                  onPointerEnter={(evt) =>
                    onTip(
                      <>
                        <div className="title">{h % 12 || 12}{h < 12 ? 'am' : 'pm'}–{(h + 1) % 12 || 12}{h + 1 < 12 || h + 1 === 24 ? 'am' : 'pm'}</div>
                        {stack.length === 0 ? (
                          <div className="t" style={{ marginBottom: 0 }}>No sessions</div>
                        ) : (
                          stack.map((s) => <TipRow key={s.g} color={GROUP_VAR[s.g]} name={s.g} value={s.v} />)
                        )}
                      </>,
                      evt,
                    )
                  }
                />
                {h % 6 === 0 ? (
                  <text className="tick" x={h * bandW + bandW / 2} y={ih + 16} textAnchor="middle">
                    {h % 12 || 12}{h < 12 ? 'a' : 'p'}
                  </text>
                ) : null}
              </g>
            )
          })}
          <line className="axis-line" x1={0} x2={iw} y1={ih} y2={ih} />
        </g>
      </svg>
      <Legend items={groups.map((g) => ({ label: g, color: GROUP_VAR[g] }))} />
    </div>
  )
}
