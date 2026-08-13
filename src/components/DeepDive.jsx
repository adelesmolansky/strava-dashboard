import { useMemo, useState } from 'react'
import { GROUP_VAR, percentile } from '../lib/metrics.js'
import {
  fmtDate, fmtDistance, fmtDuration, fmtElevation, fmtNumber, fmtPace, fmtTimeOfDay,
} from '../lib/format.js'

const COLUMNS = [
  { key: 'date', label: 'Date', sort: (a) => a.date.getTime() },
  { key: 'name', label: 'Activity', sort: (a) => a.name.toLowerCase() },
  { key: 'distance', label: 'Distance', num: true, sort: (a) => a.distance_m },
  { key: 'time', label: 'Time', num: true, sort: (a) => a.moving_time_s },
  { key: 'pace', label: 'Pace', num: true, sort: (a) => a.avg_speed_mps ?? 0 },
  { key: 'elev', label: 'Elev', num: true, sort: (a) => a.elevation_gain_m },
  { key: 'load', label: 'Effort', num: true, sort: (a) => a.load },
  { key: 'prs', label: 'PRs', num: true, sort: (a) => a.pr_count ?? 0 },
]

export function ActivityTable({ acts, units, selected, onSelect }) {
  const [sortKey, setSortKey] = useState('date')
  const [dir, setDir] = useState('desc')
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    const col = COLUMNS.find((c) => c.key === sortKey) ?? COLUMNS[0]
    const q = query.trim().toLowerCase()
    const filtered = q
      ? acts.filter(
          (a) =>
            a.name.toLowerCase().includes(q) ||
            (a.description ?? '').toLowerCase().includes(q) ||
            a.sport_type.toLowerCase().includes(q),
        )
      : acts
    const sorted = [...filtered].sort((a, b) => {
      const va = col.sort(a)
      const vb = col.sort(b)
      const cmp = typeof va === 'string' ? va.localeCompare(vb) : va - vb
      return dir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [acts, sortKey, dir, query])

  const toggle = (key) => {
    if (key === sortKey) setDir(dir === 'asc' ? 'desc' : 'asc')
    else {
      setSortKey(key)
      setDir(key === 'name' ? 'asc' : 'desc')
    }
  }

  return (
    <div>
      <div className="head-row" style={{ marginBottom: 10 }}>
        <input
          className="icon-btn"
          style={{ minWidth: 220, flex: 1, maxWidth: 340 }}
          type="search"
          placeholder="Search names and notes…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search activities"
        />
        <span className="note">{rows.length} of {acts.length} activities</span>
      </div>
      <div className="table-wrap" style={{ maxHeight: 460 }}>
        <table>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  className={c.num ? 'num' : undefined}
                  aria-sort={sortKey === c.key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    className="icon-btn"
                    style={{ background: 'transparent', border: 0, padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }}
                    onClick={() => toggle(c.key)}
                  >
                    {c.label}
                    {sortKey === c.key ? (dir === 'asc' ? ' ↑' : ' ↓') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr
                key={a.id}
                className={`act-row${selected?.id === a.id ? ' is-selected' : ''}`}
                onClick={() => onSelect(a)}
                tabIndex={0}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(a))}
              >
                <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(a.date)}</td>
                <td className="name" title={a.name}>
                  <span className="dot-sport" style={{ background: GROUP_VAR[a.group] }} />
                  {a.name}
                </td>
                <td className="num">{a.distance_m > 0 ? fmtDistance(a.distance_m, units) : '—'}</td>
                <td className="num">{fmtDuration(a.moving_time_s)}</td>
                <td className="num">{a.avg_speed_mps ? fmtPace(a.avg_speed_mps, a.group, units) : '—'}</td>
                <td className="num">{a.elevation_gain_m > 0 ? fmtElevation(a.elevation_gain_m, units) : '—'}</td>
                <td className="num">
                  {Math.round(a.load)}
                  {a.loadEstimated ? <span style={{ color: 'var(--text-muted)' }}> est</span> : null}
                </td>
                <td className="num">{a.pr_count || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <p className="empty">Nothing matches that search.</p> : null}
    </div>
  )
}

/** One activity in full, with each metric placed against its same-sport peers. */
export function ActivityDetail({ activity, acts, units }) {
  if (!activity) {
    return <p className="empty">Pick an activity from the list to see it in detail.</p>
  }
  const a = activity
  const peers = acts.filter((p) => p.group === a.group && p.id !== a.id)

  const ctx = [
    { label: 'Distance', value: a.distance_m, of: peers.map((p) => p.distance_m), fmt: (v) => fmtDistance(v, units) },
    { label: 'Duration', value: a.moving_time_s, of: peers.map((p) => p.moving_time_s), fmt: (v) => fmtDuration(v) },
    { label: 'Elevation', value: a.elevation_gain_m, of: peers.map((p) => p.elevation_gain_m), fmt: (v) => fmtElevation(v, units) },
    { label: 'Speed', value: a.avg_speed_mps ?? 0, of: peers.map((p) => p.avg_speed_mps ?? 0), fmt: () => fmtPace(a.avg_speed_mps, a.group, units) },
    { label: 'Effort', value: a.load, of: peers.map((p) => p.load), fmt: (v) => fmtNumber(v, 0) },
  ].filter((r) => r.value > 0 && r.of.some((v) => v > 0))

  return (
    <div className="detail">
      <div>
        <h3 className="title">
          <span className="dot-sport" style={{ background: GROUP_VAR[a.group], width: 11, height: 11 }} />
          {a.name}
        </h3>
        <p className="meta">
          {fmtDate(a.date, 'long')} at {fmtTimeOfDay(a.date)} · {a.sport_type}
          {a.is_trainer ? ' · indoor' : ''}
          {a.is_commute ? ' · commute' : ''}
        </p>
      </div>

      {a.description ? <p className="desc">{a.description}</p> : null}

      <div className="kv">
        <div><div className="k">Distance</div><div className="v">{a.distance_m > 0 ? fmtDistance(a.distance_m, units) : '—'}</div></div>
        <div><div className="k">Moving time</div><div className="v">{fmtDuration(a.moving_time_s, 'clock')}</div></div>
        <div><div className="k">Avg pace</div><div className="v">{a.avg_speed_mps ? fmtPace(a.avg_speed_mps, a.group, units) : '—'}</div></div>
        <div><div className="k">Elevation</div><div className="v">{fmtElevation(a.elevation_gain_m, units)}</div></div>
        <div>
          <div className="k">Relative effort</div>
          <div className="v">
            {Math.round(a.load)}
            {a.loadEstimated ? <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}> est.</span> : null}
          </div>
        </div>
        {a.avg_cadence ? <div><div className="k">Avg cadence</div><div className="v">{fmtNumber(a.avg_cadence, 0)}</div></div> : null}
        {a.total_calories ? <div><div className="k">Calories</div><div className="v">{fmtNumber(a.total_calories)}</div></div> : null}
        <div><div className="k">PRs</div><div className="v">{a.pr_count ?? 0}</div></div>
        <div><div className="k">Kudos</div><div className="v">{a.kudos_count ?? 0}</div></div>
      </div>

      {ctx.length ? (
        <div>
          <div className="k" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 8 }}>
            Against your other {a.group.toLowerCase()} sessions in range ({peers.length})
          </div>
          <div className="ctx">
            {ctx.map((r) => {
              const p = percentile(r.of, r.value) ?? 0
              return (
                <div className="r" key={r.label}>
                  <span className="lab">{r.label}</span>
                  <span className="bar">
                    <i style={{ width: `${Math.max(2, p * 100)}%`, background: GROUP_VAR[a.group] }} />
                  </span>
                  <span className="pc">
                    {r.fmt(r.value)} · {Math.round(p * 100)}th
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      <a
        className="icon-btn"
        style={{ justifySelf: 'start', textDecoration: 'none' }}
        href={`https://www.strava.com/activities/${a.id}`}
        target="_blank"
        rel="noreferrer"
      >
        Open on Strava ↗
      </a>
    </div>
  )
}
