import { useMemo, useRef, useState } from 'react'
import {
  Legend, TipRow, XAxis, YAxis, fitTicks, linePath, linearScale, niceTicks, useWidth,
} from './chart-kit.jsx'
import { GROUP_VAR, benchmarkProgress, paceTrend, rollingMedian } from '../lib/metrics.js'
import {
  fmtDate, fmtDistance, fmtElevation, fmtPaceValue, paceAxisInverted, paceLabel,
} from '../lib/format.js'

const M = { top: 14, right: 18, bottom: 30, left: 54 }

/**
 * Every session of one discipline plotted as pace over time, with a fitted
 * trend. Point area encodes distance, so a long slow ride doesn't read as a
 * bad day.
 */
export function PaceScatter({ acts, group, units, adjusted, onTip, onHide, onSelect }) {
  const [ref, width] = useWidth()
  const svgRef = useRef(null)
  const [hover, setHover] = useState(null)
  const height = 280
  const iw = Math.max(10, width - M.left - M.right)
  const ih = height - M.top - M.bottom

  const { points, fit } = useMemo(
    () => paceTrend(acts, group, units, { adjusted }),
    [acts, group, units, adjusted],
  )

  if (points.length < 2) {
    return <p className="empty">Not enough {group.toLowerCase()} sessions in this range to plot a trend.</p>
  }

  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = linearScale([Math.min(...xs), Math.max(...xs)], [0, iw])
  const yLo = Math.min(...ys)
  const yHi = Math.max(...ys)
  const pad = (yHi - yLo) * 0.12 || 1
  const inverted = paceAxisInverted(group)
  const y = inverted
    ? linearScale([yLo - pad, yHi + pad], [0, ih])
    : linearScale([yLo - pad, yHi + pad], [ih, 0])

  const dMax = Math.max(...points.map((p) => p.distance))
  const rOf = (p) => 4 + 6 * Math.sqrt(p.distance / dMax)

  const median = rollingMedian(points, 7)
  const improving = fit ? (inverted ? fit.slope < 0 : fit.slope > 0) : null
  const change = fit ? fit.delta(Math.min(...xs), Math.max(...xs)) : null

  // Nearest-point hit layer: the pointer only has to be closest, not on target.
  const move = (evt) => {
    const rect = svgRef.current.getBoundingClientRect()
    const px = evt.clientX - rect.left - M.left
    const py = evt.clientY - rect.top - M.top
    let best = null
    let bestD = Infinity
    for (const p of points) {
      const d = (x(p.x) - px) ** 2 + (y(p.y) - py) ** 2
      if (d < bestD) { bestD = d; best = p }
    }
    if (!best || bestD > 60 ** 2) { setHover(null); onHide(); return }
    setHover(best)
    const a = best.activity
    onTip(
      <>
        <div className="title">{a.name}</div>
        <div className="t">{fmtDate(a.date, 'long')}</div>
        <TipRow color={GROUP_VAR[group]} name={adjusted ? 'Flat-equivalent pace' : 'Pace'} value={`${fmtPaceValue(best.y, group, units)} ${paceLabel(group, units)}`} />
        <TipRow name="Distance" value={fmtDistance(a.distance_m, units)} />
        <TipRow name="Elevation" value={fmtElevation(a.elevation_gain_m, units)} />
        {a.relative_effort != null ? <TipRow name="Relative effort" value={a.relative_effort} /> : null}
      </>,
      evt,
    )
  }

  const yTicks = niceTicks(yLo - pad, yHi + pad, 5)
  const xTicks = fitTicks(niceTicks(Math.min(...xs), Math.max(...xs), 5), iw)

  return (
    <div ref={ref}>
      <svg
        ref={svgRef}
        width={width}
        height={height}
        onPointerMove={move}
        onPointerLeave={() => { setHover(null); onHide() }}
        onClick={() => hover && onSelect?.(hover.activity)}
        role="img"
        aria-label={`${group} pace over time`}
      >
        <g transform={`translate(${M.left},${M.top})`}>
          <YAxis scale={y} ticks={yTicks} iw={iw} format={(v) => fmtPaceValue(v, group, units)} />
          {median.length > 2 ? (
            <path
              d={linePath(median, (p) => x(p.x), (p) => y(p.y))}
              fill="none"
              stroke="var(--text-muted)"
              strokeWidth="2"
              strokeLinejoin="round"
              opacity="0.55"
            />
          ) : null}
          {fit ? (
            <line
              x1={x(Math.min(...xs))}
              y1={y(fit.at(Math.min(...xs)))}
              x2={x(Math.max(...xs))}
              y2={y(fit.at(Math.max(...xs)))}
              stroke={GROUP_VAR[group]}
              strokeWidth="2"
              strokeDasharray="5 4"
            />
          ) : null}
          {points.map((p, i) => (
            <circle
              key={i}
              cx={x(p.x)}
              cy={y(p.y)}
              r={rOf(p)}
              fill={GROUP_VAR[group]}
              fillOpacity={hover === p ? 0.95 : 0.5}
              stroke="var(--surface-1)"
              strokeWidth="2"
            />
          ))}
          <XAxis scale={x} ticks={xTicks} ih={ih} width={iw} format={(v) => fmtDate(new Date(v))} />
        </g>
      </svg>
      <Legend
        items={[
          { label: `${group} session (area = distance)`, color: GROUP_VAR[group] },
          { label: 'Trend', color: GROUP_VAR[group], mark: 'line', dashed: true },
          { label: '7-session rolling median', color: 'var(--text-muted)', mark: 'line' },
        ]}
      />
      {fit ? (
        <p className="footnote">
          Over this range the trend {improving ? 'improves' : 'slows'} by{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {group === 'Bike'
              ? `${Math.abs(change).toFixed(1)} ${paceLabel(group, units)}`
              : `${fmtPaceValue(Math.abs(change), group, units)} ${paceLabel(group, units)}`}
          </strong>
          {' '}(r² {fit.r2.toFixed(2)} — {fit.r2 < 0.15 ? 'weak fit, treat as noise' : fit.r2 < 0.4 ? 'loose fit' : 'reasonable fit'}).
          {adjusted ? ' Paces are flat-equivalent estimates, adjusted for elevation gain.' : ''}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Best pace ever sustained at each distance benchmark, as a step line. The
 * scatter answers "how am I trending"; this answers "did I actually go faster
 * than I ever have".
 */
export function BenchmarkProgress({ acts, group, units, onTip, onHide }) {
  const [ref, width] = useWidth()
  const svgRef = useRef(null)
  const height = 220
  const iw = Math.max(10, width - M.left - M.right)
  const ih = height - M.top - M.bottom

  const marks = useMemo(() => benchmarkProgress(acts, group, units), [acts, group, units])
  const active = marks.filter((m) => m.points.length >= 2)

  if (!active.length) {
    return <p className="empty">No repeated {group.toLowerCase()} sessions long enough to compare.</p>
  }

  const allX = active.flatMap((m) => m.points.map((p) => p.x))
  const allY = active.flatMap((m) => m.points.map((p) => p.best))
  const x = linearScale([Math.min(...allX), Math.max(...allX)], [0, iw])
  const lo = Math.min(...allY)
  const hi = Math.max(...allY)
  const pad = (hi - lo) * 0.15 || 1
  const inverted = paceAxisInverted(group)
  const y = inverted
    ? linearScale([lo - pad, hi + pad], [0, ih])
    : linearScale([lo - pad, hi + pad], [ih, 0])

  // Benchmarks are an ordered set (longer = harder), so they take the ordinal
  // ramp rather than categorical hues.
  const RAMP = ['var(--seq-300)', 'var(--seq-500)', 'var(--seq-700)']

  return (
    <div ref={ref}>
      <svg ref={svgRef} width={width} height={height} onPointerLeave={onHide} role="img" aria-label={`Best ${group} pace by distance over time`}>
        <g transform={`translate(${M.left},${M.top})`}>
          <YAxis scale={y} ticks={niceTicks(lo - pad, hi + pad, 4)} iw={iw} format={(v) => fmtPaceValue(v, group, units)} />
          {active.map((m, mi) => {
            const steps = []
            m.points.forEach((p, i) => {
              if (i > 0) steps.push({ x: p.x, y: m.points[i - 1].best })
              steps.push({ x: p.x, y: p.best })
            })
            return (
              <g key={m.key}>
                <path
                  d={linePath(steps, (p) => x(p.x), (p) => y(p.y))}
                  fill="none"
                  stroke={RAMP[mi] ?? 'var(--seq-700)'}
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                {m.points
                  .filter((p, i) => i === 0 || p.best !== m.points[i - 1].best)
                  .map((p, i) => (
                    <circle
                      key={i}
                      cx={x(p.x)}
                      cy={y(p.best)}
                      r="4.5"
                      fill={RAMP[mi] ?? 'var(--seq-700)'}
                      stroke="var(--surface-1)"
                      strokeWidth="2"
                      onPointerEnter={(evt) =>
                        onTip(
                          <>
                            <div className="title">{p.activity.name}</div>
                            <div className="t">{fmtDate(p.activity.date, 'long')} · {m.key}</div>
                            <TipRow color={RAMP[mi]} name="New best pace" value={`${fmtPaceValue(p.best, group, units)} ${paceLabel(group, units)}`} />
                            <TipRow name="Distance" value={fmtDistance(p.activity.distance_m, units)} />
                          </>,
                          evt,
                        )
                      }
                    />
                  ))}
                {/* No in-plot end labels: three step lines finish at similar
                    paces and would overprint. The legend and table carry the
                    identity and the values instead. */}
              </g>
            )
          })}
          <XAxis scale={x} ticks={fitTicks(niceTicks(Math.min(...allX), Math.max(...allX), 5), iw)} ih={ih} width={iw} format={(v) => fmtDate(new Date(v))} />
        </g>
      </svg>
      <Legend
        items={active.map((m, i) => ({
          label: `${m.key} — best ${fmtPaceValue(m.best, group, units)} ${paceLabel(group, units)} (${m.count} sessions)`,
          color: RAMP[i] ?? 'var(--seq-700)',
          mark: 'line',
        }))}
      />
      <details className="disclosure">
        <summary>Table view</summary>
        <div className="table-wrap" style={{ maxHeight: 200 }}>
          <table>
            <thead>
              <tr>
                <th>Benchmark</th>
                <th className="num">Sessions</th>
                <th className="num">Best pace</th>
                <th>Set on</th>
              </tr>
            </thead>
            <tbody>
              {active.map((m) => {
                const bestPoint = m.points.find((p) => p.y === m.best)
                return (
                  <tr key={m.key}>
                    <td>{m.key}</td>
                    <td className="num">{m.count}</td>
                    <td className="num">{fmtPaceValue(m.best, group, units)} {paceLabel(group, units)}</td>
                    <td>{bestPoint ? fmtDate(bestPoint.activity.date) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
