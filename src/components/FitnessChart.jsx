import { useRef, useState } from 'react'
import {
  Legend, TipRow, XAxis, YAxis, areaPath, fitTicks, linePath, linearScale, nearestIndex, niceTicks, useWidth,
} from './chart-kit.jsx'
import { fmtDate, fmtNumber } from '../lib/format.js'

const M = { top: 12, right: 16, bottom: 30, left: 44 }

/**
 * Fitness vs fatigue — a 42-day and a 7-day exponential average of daily load.
 * Both are in the same units, so they share one axis.
 */
export function FitnessFatigue({ rows, onTip, onHide }) {
  const [ref, width] = useWidth()
  const svgRef = useRef(null)
  const [hover, setHover] = useState(null)
  const height = 250
  const iw = Math.max(10, width - M.left - M.right)
  const ih = height - M.top - M.bottom

  const x = linearScale([0, Math.max(1, rows.length - 1)], [0, iw])
  const maxY = Math.max(1, ...rows.map((r) => Math.max(r.fitness, r.fatigue)))
  const y = linearScale([0, maxY * 1.08], [ih, 0])
  const ticks = niceTicks(0, maxY * 1.08, 4)
  const xTicks = tickIdx(rows.length)

  const move = (evt) => {
    if (!rows.length) return
    const i = nearestIndex(evt, svgRef.current, M.left, x, rows.map((_, k) => k))
    setHover(i)
    const r = rows[i]
    onTip(
      <>
        <div className="title">{fmtDate(r.date, 'long')}</div>
        <TipRow color="var(--series-1)" name="Fitness (42d)" value={fmtNumber(r.fitness, 1)} />
        <TipRow color="var(--series-2)" name="Fatigue (7d)" value={fmtNumber(r.fatigue, 1)} />
        <TipRow color="var(--text-muted)" name="Form" value={fmtNumber(r.form, 1)} />
        <div className="t" style={{ marginTop: 6, marginBottom: 0 }}>
          {r.sessions ? `${r.sessions} session${r.sessions > 1 ? 's' : ''} · load ${Math.round(r.load)}` : 'Rest day'}
        </div>
      </>,
      evt,
    )
  }
  const leave = () => {
    setHover(null)
    onHide()
  }

  const last = rows.at(-1)

  return (
    <div ref={ref}>
      <svg
        ref={svgRef}
        width={width}
        height={height}
        onPointerMove={move}
        onPointerLeave={leave}
        role="img"
        aria-label="Fitness and fatigue over time"
      >
        <g transform={`translate(${M.left},${M.top})`}>
          <YAxis scale={y} ticks={ticks} iw={iw} format={(v) => fmtNumber(v, 0)} />
          {hover != null ? (
            <line className="axis-line" x1={x(hover)} x2={x(hover)} y1={0} y2={ih} />
          ) : null}
          <path
            d={areaPath(rows.map((_, i) => i), (i) => x(i), () => ih, (i) => y(rows[i].fitness))}
            fill="var(--series-1)"
            opacity="0.10"
          />
          <path
            d={linePath(rows.map((_, i) => i), (i) => x(i), (i) => y(rows[i].fatigue))}
            fill="none"
            stroke="var(--series-2)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d={linePath(rows.map((_, i) => i), (i) => x(i), (i) => y(rows[i].fitness))}
            fill="none"
            stroke="var(--series-1)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {hover != null ? (
            <>
              <circle cx={x(hover)} cy={y(rows[hover].fitness)} r="4" fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth="2" />
              <circle cx={x(hover)} cy={y(rows[hover].fatigue)} r="4" fill="var(--series-2)" stroke="var(--surface-1)" strokeWidth="2" />
            </>
          ) : null}
          {last ? (
            <text
              className="mark-label"
              x={iw - 2}
              y={Math.max(10, y(last.fitness) - 10)}
              textAnchor="end"
              fill="var(--series-1)"
            >
              {fmtNumber(last.fitness, 0)}
            </text>
          ) : null}
          <XAxis scale={x} ticks={fitTicks(xTicks, iw)} ih={ih} width={iw} format={(i) => fmtDate(rows[i].date)} />
        </g>
      </svg>
      <Legend
        items={[
          { label: 'Fitness — 42-day average', color: 'var(--series-1)', mark: 'line' },
          { label: 'Fatigue — 7-day average', color: 'var(--series-2)', mark: 'line' },
        ]}
      />
    </div>
  )
}

/**
 * Form (fitness − fatigue): a diverging area around zero. Positive means rested
 * relative to recent training, negative means carrying fatigue.
 */
export function FormChart({ rows, onTip, onHide }) {
  const [ref, width] = useWidth()
  const svgRef = useRef(null)
  const [hover, setHover] = useState(null)
  const height = 170
  const iw = Math.max(10, width - M.left - M.right)
  const ih = height - M.top - M.bottom
  const clipId = 'form-clip'

  const x = linearScale([0, Math.max(1, rows.length - 1)], [0, iw])
  const lim = Math.max(1, ...rows.map((r) => Math.abs(r.form))) * 1.12
  const y = linearScale([-lim, lim], [ih, 0])
  const zero = y(0)

  const move = (evt) => {
    if (!rows.length) return
    const i = nearestIndex(evt, svgRef.current, M.left, x, rows.map((_, k) => k))
    setHover(i)
    const r = rows[i]
    onTip(
      <>
        <div className="title">{fmtDate(r.date, 'long')}</div>
        <TipRow color={r.form >= 0 ? 'var(--series-1)' : 'var(--series-2)'} name="Form" value={fmtNumber(r.form, 1)} />
        <div className="t" style={{ marginTop: 6, marginBottom: 0 }}>
          {r.form >= 0 ? 'Fresher than recent average' : 'Carrying fatigue'}
        </div>
      </>,
      evt,
    )
  }

  const path = areaPath(rows.map((_, i) => i), (i) => x(i), () => zero, (i) => y(rows[i].form))

  return (
    <div ref={ref}>
      <svg
        ref={svgRef}
        width={width}
        height={height}
        onPointerMove={move}
        onPointerLeave={() => { setHover(null); onHide() }}
        role="img"
        aria-label="Training form over time"
      >
        <defs>
          <clipPath id={`${clipId}-pos`}><rect x="0" y="0" width={iw} height={zero} /></clipPath>
          <clipPath id={`${clipId}-neg`}><rect x="0" y={zero} width={iw} height={ih - zero} /></clipPath>
        </defs>
        <g transform={`translate(${M.left},${M.top})`}>
          <YAxis scale={y} ticks={[-Math.round(lim * 0.6), 0, Math.round(lim * 0.6)]} iw={iw} format={(v) => fmtNumber(v, 0)} />
          <path d={path} fill="var(--series-1)" opacity="0.6" clipPath={`url(#${clipId}-pos)`} />
          <path d={path} fill="var(--series-2)" opacity="0.6" clipPath={`url(#${clipId}-neg)`} />
          <line className="axis-line" x1={0} x2={iw} y1={zero} y2={zero} />
          {hover != null ? (
            <>
              <line className="axis-line" x1={x(hover)} x2={x(hover)} y1={0} y2={ih} />
              <circle cx={x(hover)} cy={y(rows[hover].form)} r="4" fill={rows[hover].form >= 0 ? 'var(--series-1)' : 'var(--series-2)'} stroke="var(--surface-1)" strokeWidth="2" />
            </>
          ) : null}
          <XAxis scale={x} ticks={fitTicks(tickIdx(rows.length), iw)} ih={ih} width={iw} format={(i) => fmtDate(rows[i].date)} />
        </g>
      </svg>
      <Legend
        items={[
          { label: 'Fresh (form > 0)', color: 'var(--series-1)' },
          { label: 'Fatigued (form < 0)', color: 'var(--series-2)' },
        ]}
      />
    </div>
  )
}

/** Acute:chronic ratio with the steady-zone band drawn behind it. */
export function AcwrChart({ rows, onTip, onHide }) {
  const [ref, width] = useWidth()
  const svgRef = useRef(null)
  const [hover, setHover] = useState(null)
  const height = 200
  const iw = Math.max(10, width - M.left - M.right)
  const ih = height - M.top - M.bottom

  const valid = rows.filter((r) => r.acwr != null)
  const x = linearScale([0, Math.max(1, valid.length - 1)], [0, iw])
  const maxY = Math.max(1.6, ...valid.map((r) => r.acwr))
  const y = linearScale([0, maxY * 1.05], [ih, 0])

  if (!valid.length) {
    return <p className="empty">Needs at least 28 days of history in the selected range.</p>
  }

  const move = (evt) => {
    const i = nearestIndex(evt, svgRef.current, M.left, x, valid.map((_, k) => k))
    setHover(i)
    const r = valid[i]
    const state = r.acwr > 1.5 ? 'Sharp spike' : r.acwr > 1.3 ? 'Ramping up' : r.acwr < 0.8 ? 'Backing off' : 'Steady'
    onTip(
      <>
        <div className="title">{fmtDate(r.date, 'long')}</div>
        <TipRow color="var(--series-1)" name="Acute : chronic" value={r.acwr.toFixed(2)} />
        <TipRow name="Last 7 days" value={Math.round(r.acute)} />
        <TipRow name="4-week average" value={Math.round(r.chronic)} />
        <div className="t" style={{ marginTop: 6, marginBottom: 0 }}>{state}</div>
      </>,
      evt,
    )
  }

  return (
    <div ref={ref}>
      <svg
        ref={svgRef}
        width={width}
        height={height}
        onPointerMove={move}
        onPointerLeave={() => { setHover(null); onHide() }}
        role="img"
        aria-label="Acute to chronic workload ratio"
      >
        <g transform={`translate(${M.left},${M.top})`}>
          <rect x={0} y={y(1.3)} width={iw} height={Math.max(0, y(0.8) - y(1.3))} fill="var(--good)" opacity="0.10" />
          <YAxis scale={y} ticks={[0.5, 1.0, 1.5, 2.0].filter((t) => t <= maxY * 1.05)} iw={iw} format={(v) => v.toFixed(1)} />
          <text className="tick" x={4} y={y(1.05)} dy="0.32em" fill="var(--text-muted)">steady zone</text>
          <path
            d={linePath(valid.map((_, i) => i), (i) => x(i), (i) => y(valid[i].acwr))}
            fill="none"
            stroke="var(--series-1)"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {hover != null ? (
            <>
              <line className="axis-line" x1={x(hover)} x2={x(hover)} y1={0} y2={ih} />
              <circle cx={x(hover)} cy={y(valid[hover].acwr)} r="4" fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth="2" />
            </>
          ) : null}
          <XAxis scale={x} ticks={fitTicks(tickIdx(valid.length), iw)} ih={ih} width={iw} format={(i) => fmtDate(valid[i].date)} />
        </g>
      </svg>
      <p className="footnote">
        This week's load ÷ the last four weeks' weekly average. The shaded band (0.8–1.3) is the commonly
        cited steady range; sustained time above it is a fast ramp.
      </p>
    </div>
  )
}

function tickIdx(n, count = 6) {
  if (n <= 1) return [0]
  const step = Math.max(1, Math.floor(n / count))
  const out = []
  for (let i = 0; i < n; i += step) out.push(i)
  // Only add the final tick if it won't collide with the one before it.
  const last = out.at(-1)
  if (last !== n - 1 && n - 1 - last >= step * 0.6) out.push(n - 1)
  return out
}
