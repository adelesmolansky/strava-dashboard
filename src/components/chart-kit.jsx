import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

// ── Responsive width ─────────────────────────────────────────────────────────
export function useWidth(initial = 640) {
  const ref = useRef(null)
  const [width, setWidth] = useState(initial)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width
      if (w > 0) setWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

// ── Tooltip ──────────────────────────────────────────────────────────────────
export function useTooltip() {
  const [tip, setTip] = useState(null)
  const show = useCallback((content, evt) => {
    setTip({ content, x: evt.clientX, y: evt.clientY })
  }, [])
  const hide = useCallback(() => setTip(null), [])
  return { tip, show, hide }
}

export function Tooltip({ tip }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ left: -9999, top: -9999 })
  useEffect(() => {
    if (!tip || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    const pad = 14
    let left = tip.x + pad
    let top = tip.y + pad
    if (left + r.width > window.innerWidth - 8) left = tip.x - r.width - pad
    if (top + r.height > window.innerHeight - 8) top = tip.y - r.height - pad
    setPos({ left: Math.max(8, left), top: Math.max(8, top) })
  }, [tip])
  if (!tip) return null
  return (
    <div className="tip" ref={ref} style={{ left: pos.left, top: pos.top }} role="tooltip">
      {tip.content}
    </div>
  )
}

/** Tooltip row: value leads, series name follows, keyed by a short stroke. */
export function TipRow({ color, name, value }) {
  return (
    <div className="row">
      {color ? <span className="key" style={{ background: color }} /> : null}
      <span className="name">{name}</span>
      <span className="spacer" />
      <span className="val">{value}</span>
    </div>
  )
}

// ── Scales ───────────────────────────────────────────────────────────────────
export function linearScale([d0, d1], [r0, r1]) {
  const span = d1 - d0 || 1
  const fn = (v) => r0 + ((v - d0) / span) * (r1 - r0)
  fn.invert = (p) => d0 + ((p - r0) / (r1 - r0 || 1)) * span
  fn.domain = [d0, d1]
  fn.range = [r0, r1]
  return fn
}

/** "Nice" ticks that land on 1/2/5×10ⁿ. */
export function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min || 0]
  const span = max - min
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * mag
  const start = Math.ceil(min / step) * step
  const out = []
  for (let v = start; v <= max + step * 0.001; v += step) out.push(Number(v.toFixed(10)))
  return out
}

/**
 * Thin a tick list to what the available width can actually show, so narrow
 * viewports don't overprint their date labels.
 */
export function fitTicks(ticks, width, perLabel = 92) {
  const room = Math.max(2, Math.floor(width / perLabel))
  if (ticks.length <= room) return ticks
  const step = Math.ceil(ticks.length / room)
  return ticks.filter((_, i) => i % step === 0)
}

export function extent(values) {
  let lo = Infinity
  let hi = -Infinity
  for (const v of values) {
    if (!Number.isFinite(v)) continue
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  return lo === Infinity ? [0, 1] : [lo, hi]
}

// ── Frame ────────────────────────────────────────────────────────────────────
/**
 * A chart frame that reserves room for the x-axis band, so axis labels are never
 * clipped by a fixed container height.
 */
export function Frame({ height, margin, width, children, ...rest }) {
  const m = { top: 12, right: 14, bottom: 26, left: 44, ...margin }
  const iw = Math.max(10, width - m.left - m.right)
  const ih = Math.max(10, height - m.top - m.bottom)
  return (
    <svg width={width} height={height} role="img" {...rest}>
      <g transform={`translate(${m.left},${m.top})`}>{children({ iw, ih, m })}</g>
    </svg>
  )
}

export function YAxis({ scale, ticks, iw, format = (v) => v, grid = true }) {
  return (
    <g aria-hidden="true">
      {ticks.map((t) => (
        <g key={t} transform={`translate(0,${scale(t)})`}>
          {grid ? <line className="grid-line" x1={0} x2={iw} /> : null}
          <text className="tick tick-num" x={-8} dy="0.32em" textAnchor="end">
            {format(t)}
          </text>
        </g>
      ))}
    </g>
  )
}

export function XAxis({ ticks, ih, format = (v) => v, scale, width }) {
  return (
    <g aria-hidden="true">
      <line className="axis-line" y1={ih} y2={ih} x1={0} x2={width ?? scale.range[1]} />
      {ticks.map((t, i) => (
        <text key={i} className="tick" x={scale(t)} y={ih + 16} textAnchor="middle">
          {format(t)}
        </text>
      ))}
    </g>
  )
}

// ── Marks ────────────────────────────────────────────────────────────────────
/**
 * A bar whose data-end is rounded 4px and whose baseline end is square, so the
 * mark stays anchored to the axis.
 */
export function barPath(x, y, w, h, r = 4) {
  const rad = Math.max(0, Math.min(r, w / 2, h))
  if (h <= 0.5) return ''
  return `M${x},${y + h} L${x},${y + rad} Q${x},${y} ${x + rad},${y} L${x + w - rad},${y} Q${x + w},${y} ${x + w},${y + rad} L${x + w},${y + h} Z`
}

/** Rounded top only on the topmost segment of a stack. */
export function segPath(x, y, w, h, roundTop) {
  if (h <= 0.5) return ''
  return roundTop ? barPath(x, y, w, h, 4) : `M${x},${y} h${w} v${h} h${-w} Z`
}

export function linePath(points, x, y) {
  return points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p).toFixed(2)},${y(p).toFixed(2)}`)
    .join(' ')
}

export function areaPath(points, x, y0, y1) {
  if (!points.length) return ''
  const up = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p).toFixed(2)},${y1(p).toFixed(2)}`).join(' ')
  const down = [...points]
    .reverse()
    .map((p) => `L${x(p).toFixed(2)},${y0(p).toFixed(2)}`)
    .join(' ')
  return `${up} ${down} Z`
}

// ── Legend ───────────────────────────────────────────────────────────────────
export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <span className="item" key={it.label}>
          <span
            className={it.mark === 'line' ? 'line' : 'rect'}
            style={{
              background: it.dashed ? 'transparent' : it.color,
              borderTop: it.dashed ? `2px dashed ${it.color}` : undefined,
              height: it.dashed ? 0 : undefined,
            }}
          />
          {it.label}
        </span>
      ))}
    </div>
  )
}

// ── Crosshair helper ─────────────────────────────────────────────────────────
/** Nearest index along x for a pointer event, given a scale and data. */
export function nearestIndex(evt, svgEl, marginLeft, scale, values) {
  const rect = svgEl.getBoundingClientRect()
  const px = evt.clientX - rect.left - marginLeft
  const target = scale.invert(px)
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < values.length; i++) {
    const d = Math.abs(values[i] - target)
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

export function useChartId(prefix = 'c') {
  return useMemo(() => `${prefix}-${Math.random().toString(36).slice(2, 9)}`, [prefix])
}
