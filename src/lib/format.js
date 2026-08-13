// ── Units ────────────────────────────────────────────────────────────────────
// Strava returns metric. The athlete profile is set to Imperial, so that's the
// default, but everything routes through here so the toggle is one switch.

export const M_PER_MI = 1609.344
export const M_PER_KM = 1000
export const M_PER_FT = 0.3048
export const M_PER_YD = 0.9144

export function distance(meters, units) {
  return units === 'imperial' ? meters / M_PER_MI : meters / M_PER_KM
}
export const distanceUnit = (units) => (units === 'imperial' ? 'mi' : 'km')

export function elevation(meters, units) {
  return units === 'imperial' ? meters / M_PER_FT : meters
}
export const elevationUnit = (units) => (units === 'imperial' ? 'ft' : 'm')

export function fmtDistance(meters, units, digits = 1) {
  const v = distance(meters, units)
  return `${v.toFixed(v >= 100 ? 0 : digits)} ${distanceUnit(units)}`
}

export function fmtElevation(meters, units) {
  return `${Math.round(elevation(meters, units)).toLocaleString()} ${elevationUnit(units)}`
}

// ── Time ─────────────────────────────────────────────────────────────────────
export function fmtDuration(seconds, style = 'short') {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (style === 'clock') {
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
      : `${m}:${String(sec).padStart(2, '0')}`
  }
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`
  if (m > 0) return `${m}m`
  return `${sec}s`
}

export function fmtHours(seconds, digits = 1) {
  return `${(seconds / 3600).toFixed(digits)}h`
}

// ── Pace & speed ─────────────────────────────────────────────────────────────
// Each sport gets the readout its athletes actually use:
//   Run      → min per mile / km
//   Bike     → mph / kph
//   Swim     → min per 100 yd / 100 m
function mmss(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '—'
  const m = Math.floor(totalSeconds / 60)
  const s = Math.round(totalSeconds % 60)
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`
}

/** Seconds per display unit — the value charts plot on the y-axis. */
export function paceValue(mps, group, units) {
  if (!mps || mps <= 0) return null
  if (group === 'Bike') {
    return units === 'imperial' ? (mps * 3600) / M_PER_MI : (mps * 3600) / M_PER_KM
  }
  if (group === 'Swim') {
    const per = units === 'imperial' ? 100 * M_PER_YD : 100
    return per / mps
  }
  const per = units === 'imperial' ? M_PER_MI : M_PER_KM
  return per / mps
}

export function paceLabel(group, units) {
  if (group === 'Bike') return units === 'imperial' ? 'mph' : 'kph'
  if (group === 'Swim') return units === 'imperial' ? '/100yd' : '/100m'
  return units === 'imperial' ? '/mi' : '/km'
}

export function fmtPace(mps, group, units) {
  const v = paceValue(mps, group, units)
  if (v == null) return '—'
  if (group === 'Bike') return `${v.toFixed(1)} ${paceLabel(group, units)}`
  return `${mmss(v)}${paceLabel(group, units)}`
}

/** Format an already-computed axis value back into a readable tick. */
export function fmtPaceValue(v, group, units) {
  if (!Number.isFinite(v)) return '—'
  if (group === 'Bike') return v.toFixed(1)
  return mmss(v)
}

/** For pace-style axes, lower is better, so the axis is inverted. */
export const paceAxisInverted = (group) => group !== 'Bike'

// ── Dates ────────────────────────────────────────────────────────────────────
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Parse 'YYYY-MM-DDTHH:MM:SS' as wall-clock local time (no timezone shifting). */
export function parseLocal(s) {
  const [d, t = '00:00:00'] = String(s).split('T')
  const [y, mo, da] = d.split('-').map(Number)
  const [h, mi, se] = t.split(':').map(Number)
  return new Date(y, mo - 1, da, h || 0, mi || 0, Math.floor(se) || 0)
}

export const dayKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function fmtDate(d, style = 'short') {
  const date = typeof d === 'string' ? parseLocal(d) : d
  if (style === 'long') return `${DAYS[date.getDay()]}, ${MONTHS[date.getMonth()]} ${date.getDate()}`
  if (style === 'month') return MONTHS[date.getMonth()]
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`
}

export function fmtTimeOfDay(d) {
  const date = typeof d === 'string' ? parseLocal(d) : d
  let h = date.getHours()
  const m = String(date.getMinutes()).padStart(2, '0')
  const ap = h >= 12 ? 'pm' : 'am'
  h = h % 12 || 12
  return `${h}:${m}${ap}`
}

export const WEEKDAYS = DAYS
export const MONTH_NAMES = MONTHS

export function fmtNumber(n, digits = 0) {
  if (!Number.isFinite(n)) return '—'
  return n.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export function fmtSigned(n, digits = 0, suffix = '') {
  if (!Number.isFinite(n)) return '—'
  const s = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${s}${Math.abs(n).toFixed(digits)}${suffix}`
}
