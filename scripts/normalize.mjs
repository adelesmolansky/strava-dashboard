// Turn the raw Strava snapshot (data/activities.json) into the flat row shape
// used by both Supabase and the offline fallback (public/activities.json).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function toRow(a) {
  const s = a.summary ?? {}
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    id: Number(a.id),
    name: a.name ?? '',
    description: a.description ?? null,
    sport_type: a.sport_type ?? 'Workout',
    start_local: a.start_local,
    gear_id: a.gear_id ?? null,
    is_commute: Boolean(a.is_commute),
    is_trainer: Boolean(a.is_trainer),
    distance_m: num(s.distance) ?? 0,
    moving_time_s: Math.round(num(s.moving_time) ?? 0),
    elapsed_time_s: Math.round(num(s.elapsed_time) ?? 0),
    elevation_gain_m: num(s.elevation_gain) ?? 0,
    avg_speed_mps: num(s.avg_speed),
    max_speed_mps: num(s.max_speed),
    relative_effort: num(s.relative_effort) == null ? null : Math.round(s.relative_effort),
    total_calories: num(s.total_calories) == null ? null : Math.round(s.total_calories),
    avg_cadence: num(s.avg_cadence),
    kudos_count: Math.round(num(s.kudos_count) ?? 0),
    achievement_count: Math.round(num(s.achievement_count) ?? 0),
    pr_count: Math.round(num(s.pr_count) ?? 0),
  }
}

function main() {
  const raw = JSON.parse(readFileSync(resolve(root, 'data/activities.json'), 'utf8'))
  const rows = raw
    .map(toRow)
    .filter((r) => r.id && r.start_local)
    .sort((a, b) => a.start_local.localeCompare(b.start_local))

  // dedupe by id, last write wins
  const byId = new Map(rows.map((r) => [r.id, r]))
  const out = [...byId.values()]

  mkdirSync(resolve(root, 'public'), { recursive: true })
  writeFileSync(resolve(root, 'public/activities.json'), JSON.stringify(out))

  const sports = out.reduce((m, r) => ((m[r.sport_type] = (m[r.sport_type] ?? 0) + 1), m), {})
  console.log(`normalized ${out.length} activities`)
  console.log(`range      ${out[0].start_local} → ${out.at(-1).start_local}`)
  console.log('sports    ', sports)
  console.log('wrote      public/activities.json')
}

if (import.meta.url === `file://${process.argv[1]}`) main()
