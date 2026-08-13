// Upsert the normalized snapshot into Supabase.
// Usage:  node scripts/load.mjs        (reads .env)
import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toRow } from './normalize.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// tiny .env reader so there's no dotenv dependency
const envPath = resolve(root, '.env')
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !key || url.includes('YOUR-PROJECT-REF')) {
  console.error(`
Missing credentials.

  1. cp .env.example .env
  2. fill in VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
  3. run the SQL in supabase/schema.sql via the Supabase SQL editor
  4. npm run sync
`)
  process.exit(1)
}

const supabase = createClient(url, key, { auth: { persistSession: false } })

const raw = JSON.parse(readFileSync(resolve(root, 'data/activities.json'), 'utf8'))
const rows = raw.map((a) => ({ ...toRow(a), raw: a })).filter((r) => r.id && r.start_local)

console.log(`upserting ${rows.length} activities → ${url}`)

const CHUNK = 100
let done = 0
for (let i = 0; i < rows.length; i += CHUNK) {
  const batch = rows.slice(i, i + CHUNK)
  const { error } = await supabase
    .from('strava_activities')
    .upsert(batch, { onConflict: 'id' })
  if (error) {
    console.error(`\nfailed on rows ${i}–${i + batch.length}:`, error.message)
    if (/does not exist/i.test(error.message)) {
      console.error('→ Run supabase/schema.sql in the Supabase SQL editor first.')
    }
    process.exit(1)
  }
  done += batch.length
  process.stdout.write(`\r  ${done}/${rows.length}`)
}

const { count } = await supabase
  .from('strava_activities')
  .select('*', { count: 'exact', head: true })

console.log(`\ndone — table now holds ${count} activities`)
