import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

const configured =
  Boolean(url && anonKey) && !url.includes('YOUR-PROJECT-REF') && !anonKey.includes('YOUR-ANON')

export const supabase = configured ? createClient(url, anonKey) : null

const COLUMNS = [
  'id',
  'name',
  'description',
  'sport_type',
  'start_local',
  'gear_id',
  'is_commute',
  'is_trainer',
  'distance_m',
  'moving_time_s',
  'elapsed_time_s',
  'elevation_gain_m',
  'avg_speed_mps',
  'max_speed_mps',
  'relative_effort',
  'total_calories',
  'avg_cadence',
  'kudos_count',
  'achievement_count',
  'pr_count',
].join(',')

/**
 * Load every activity. Uses Supabase when it's configured; otherwise falls back
 * to the snapshot bundled in /public so the dashboard works before the database
 * is wired up. Returns the source so the UI can say which one it used.
 */
export async function loadActivities() {
  if (supabase) {
    const page = 1000
    const rows = []
    for (let from = 0; ; from += page) {
      const { data, error } = await supabase
        .from('strava_activities')
        .select(COLUMNS)
        .order('start_local', { ascending: true })
        .range(from, from + page - 1)
      if (error) {
        const snapshot = await loadSnapshot()
        return { ...snapshot, source: 'snapshot', warning: `Supabase: ${error.message}` }
      }
      rows.push(...data)
      if (data.length < page) break
    }
    if (rows.length === 0) {
      const snapshot = await loadSnapshot()
      return {
        ...snapshot,
        source: 'snapshot',
        warning: 'Supabase table is empty — run `npm run sync` to load it.',
      }
    }
    return { activities: rows, source: 'supabase' }
  }
  const snapshot = await loadSnapshot()
  return { ...snapshot, source: 'snapshot' }
}

async function loadSnapshot() {
  const res = await fetch(`${import.meta.env.BASE_URL}activities.json`)
  if (!res.ok) throw new Error(`Could not load the local snapshot (${res.status})`)
  return { activities: await res.json() }
}
