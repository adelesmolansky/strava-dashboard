import { useMemo, useRef } from 'react'
import {
  Frame, Legend, TipRow, XAxis, YAxis, extent, fitTicks, linearScale, niceTicks, nearestIndex, segPath, useWidth,
} from './chart-kit.jsx'
import { GROUPS, GROUP_VAR, TRI_GROUPS } from '../lib/metrics.js'
import { fmtDate, fmtHours, fmtNumber } from '../lib/format.js'

const GAP = 2 // surface gap between stacked segments and adjacent bars

/** Weekly training time by discipline — the shape of the training week. */
export function WeeklyStack({ weeks, activeGroups, metric, onTip, onHide }) {
  const [ref, width] = useWidth()
  const svgRef = useRef(null)
  const height = 260
  const m = { top: 12, right: 14, bottom: 30, left: 52 }

  const groups = GROUPS.filter((g) => activeGroups.includes(g))
  const valueOf = (w, g) => (metric === 'time' ? w[g].seconds / 3600 : w[g].load)
  const totalOf = (w) => groups.reduce((t, g) => t + valueOf(w, g), 0)

  // Headroom above the tallest bar so its direct label isn't clipped.
  const maxY = Math.max(1, ...weeks.map(totalOf)) * 1.12
  const iw = Math.max(10, width - m.left - m.right)
  const ih = height - m.top - m.bottom
  const bandW = iw / Math.max(1, weeks.length)
  const barW = Math.max(3, bandW - GAP * 2)
  const y = linearScale([0, maxY], [ih, 0])
  const ticks = niceTicks(0, maxY / 1.12, 4)

  const fmtY = (v) => (metric === 'time' ? `${fmtNumber(v, 0)}h` : fmtNumber(v, 0))
  const fmtV = (v) => (metric === 'time' ? `${v.toFixed(1)} h` : `${Math.round(v)}`)

  const handleMove = (evt) => {
    if (!weeks.length) return
    const rect = svgRef.current.getBoundingClientRect()
    const px = evt.clientX - rect.left - m.left
    const i = Math.max(0, Math.min(weeks.length - 1, Math.floor(px / bandW)))
    const w = weeks[i]
    onTip(
      <>
        <div className="title">Week of {fmtDate(w.date)}</div>
        <div className="t">{w.sessions} sessions · {w.activeDays}/7 days</div>
        {groups
          .filter((g) => valueOf(w, g) > 0)
          .map((g) => (
            <TipRow key={g} color={GROUP_VAR[g]} name={g} value={fmtV(valueOf(w, g))} />
          ))}
        <TipRow name="Total" value={fmtV(totalOf(w))} />
      </>,
      evt,
    )
  }

  // Direct-label the biggest week so the chart reads without a hover.
  const peakIdx = weeks.reduce((bi, w, i, arr) => (totalOf(w) > totalOf(arr[bi]) ? i : bi), 0)

  return (
    <div ref={ref}>
      <svg
        ref={svgRef}
        width={width}
        height={height}
        onPointerMove={handleMove}
        onPointerLeave={onHide}
        role="img"
        aria-label={`Weekly ${metric === 'time' ? 'training hours' : 'training load'} by discipline`}
      >
        <g transform={`translate(${m.left},${m.top})`}>
          <YAxis scale={y} ticks={ticks} iw={iw} format={fmtY} />
          {weeks.map((w, i) => {
            let acc = 0
            const stack = groups
              .map((g) => ({ g, v: valueOf(w, g) }))
              .filter((s) => s.v > 0)
            return (
              <g key={w.key}>
                {stack.map((s, si) => {
                  const y1 = y(acc)
                  acc += s.v
                  const y0 = y(acc)
                  const h = Math.max(0, y1 - y0 - (si < stack.length - 1 ? GAP : 0))
                  return (
                    <path
                      key={s.g}
                      d={segPath(i * bandW + GAP, y0, barW, h, si === stack.length - 1)}
                      fill={GROUP_VAR[s.g]}
                    />
                  )
                })}
                {i === peakIdx && totalOf(w) > 0 ? (
                  <text className="mark-label" x={i * bandW + GAP + barW / 2} y={y(totalOf(w)) - 7} textAnchor="middle">
                    {fmtY(totalOf(w))}
                  </text>
                ) : null}
              </g>
            )
          })}
          <XAxis
            scale={linearScale([0, weeks.length], [bandW / 2, iw + bandW / 2])}
            ticks={fitTicks(weeks.map((_, i) => i), iw, 80)}
            ih={ih}
            width={iw}
            format={(i) => fmtDate(weeks[i].date)}
          />
        </g>
      </svg>
      <Legend items={groups.map((g) => ({ label: g, color: GROUP_VAR[g] }))} />
    </div>
  )
}

/**
 * Discipline share against the balance a 70.3 actually rewards. Not a pie —
 * a diverging bar around the target, because the question is "how far off," and
 * that has a sign.
 */
export function BalanceGauge({ totals, units }) {
  // Reference split of weekly training TIME for a middle-distance triathlete.
  const TARGET = { Swim: 0.22, Bike: 0.45, Run: 0.28, Strength: 0.05 }
  const tri = useMemo(() => {
    const relevant = ['Swim', 'Bike', 'Run', 'Strength']
    const total = relevant.reduce((t, g) => t + totals.byGroup[g].seconds, 0)
    return relevant.map((g) => {
      const share = total ? totals.byGroup[g].seconds / total : 0
      return { g, share, target: TARGET[g], diff: share - TARGET[g], seconds: totals.byGroup[g].seconds }
    })
  }, [totals])

  const maxDiff = Math.max(0.08, ...tri.map((t) => Math.abs(t.diff)))

  return (
    <div>
      <div className="ctx" style={{ gap: 12 }}>
        {tri.map(({ g, share, target, diff, seconds }) => {
          const half = 50
          const w = (Math.abs(diff) / maxDiff) * half
          return (
            <div className="r" key={g} style={{ gridTemplateColumns: '86px 1fr 96px' }}>
              <span className="lab" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                <span className="dot-sport" style={{ background: GROUP_VAR[g] }} />
                {g}
              </span>
              <span
                className="bar"
                style={{ background: 'var(--diverge-mid)', height: 10, position: 'relative' }}
                title={`${(share * 100).toFixed(0)}% of time vs ${(target * 100).toFixed(0)}% reference`}
              >
                {/* The bar keeps the discipline's own colour — identity never
                    changes hue. Direction from centre carries the sign, and the
                    signed number spells it out. */}
                <i
                  style={{
                    left: diff >= 0 ? '50%' : `${50 - w}%`,
                    width: `${w}%`,
                    right: 'auto',
                    background: GROUP_VAR[g],
                  }}
                />
                <i
                  style={{
                    left: 'calc(50% - 0.5px)',
                    width: 1,
                    background: 'var(--axis)',
                    borderRadius: 0,
                  }}
                />
              </span>
              <span className="pc" style={{ textAlign: 'right' }}>
                {(share * 100).toFixed(0)}%{' '}
                <span style={{ color: 'var(--text-muted)' }}>
                  ({diff >= 0 ? '+' : '−'}
                  {Math.abs(diff * 100).toFixed(0)} {diff >= 0 ? 'over' : 'under'})
                </span>
              </span>
            </div>
          )
        })}
      </div>
      <p className="footnote">
        Share of training time vs. a reference 70.3 split (swim 22 · bike 45 · run 28 · strength 5).
        Bars show the gap, not the total — right of centre means over-weighted.
      </p>
      <details className="disclosure">
        <summary>Table view</summary>
        <div className="table-wrap" style={{ maxHeight: 200 }}>
          <table>
            <thead>
              <tr>
                <th>Discipline</th>
                <th className="num">Time</th>
                <th className="num">Share</th>
                <th className="num">Reference</th>
                <th className="num">Gap</th>
              </tr>
            </thead>
            <tbody>
              {tri.map(({ g, share, target, diff, seconds }) => (
                <tr key={g}>
                  <td>{g}</td>
                  <td className="num">{fmtHours(seconds)}</td>
                  <td className="num">{(share * 100).toFixed(1)}%</td>
                  <td className="num">{(target * 100).toFixed(0)}%</td>
                  <td className="num">{diff >= 0 ? '+' : '−'}{Math.abs(diff * 100).toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

export function WeeklyTable({ weeks, activeGroups, units }) {
  const groups = GROUPS.filter((g) => activeGroups.includes(g))
  return (
    <details className="disclosure">
      <summary>Table view</summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Week of</th>
              <th className="num">Sessions</th>
              <th className="num">Days</th>
              {groups.map((g) => (
                <th className="num" key={g}>{g}</th>
              ))}
              <th className="num">Total</th>
              <th className="num">Load</th>
            </tr>
          </thead>
          <tbody>
            {[...weeks].reverse().map((w) => (
              <tr key={w.key}>
                <td>{fmtDate(w.date)}</td>
                <td className="num">{w.sessions}</td>
                <td className="num">{w.activeDays}</td>
                {groups.map((g) => (
                  <td className="num" key={g}>
                    {w[g].seconds ? fmtHours(w[g].seconds) : '—'}
                  </td>
                ))}
                <td className="num">{fmtHours(w.seconds)}</td>
                <td className="num">{Math.round(w.load)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
