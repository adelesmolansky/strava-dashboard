# Training dashboard

A Strava analytics site for triathlon training, built around four questions Strava
doesn't answer well: **is my discipline balance right, am I actually getting faster,
am I training consistently, and what happened in this one session.**

Six months of your Strava history (359 activities, Feb 10 – Aug 13) is bundled as a
snapshot so the site runs immediately, and reads live from Supabase once you've
loaded the table.

---

## Quick start

```bash
npm install
npm run dev
```

That's it — it opens at `http://localhost:5173` using the bundled snapshot. The pill
in the top right says **Local snapshot** until Supabase is wired up.

## Connecting Supabase

```bash
cp .env.example .env      # then fill in your project URL and keys
```

Two steps remain, and the first has to happen in the browser because creating tables
needs the SQL editor:

**1. Create the table.** Open your project's SQL editor in the Supabase dashboard
(Dashboard → SQL Editor → New query), paste the contents of `supabase/schema.sql`,
and run it. It creates
`strava_activities`, its indexes, a read-only policy for the anon key, and a
`strava_daily` convenience view.

**2. Load the data.**

```bash
npm run sync
```

This normalizes `data/activities.json` and upserts all 359 rows. Re-running it is
safe — rows upsert on `id`, so nothing duplicates.

Restart `npm run dev` and the pill flips to **Live from Supabase**.

### If something goes wrong

The site never hard-fails on Supabase. If the table is missing, empty, or the
request errors, it falls back to the snapshot and prints the reason under the
header, so you always see your data.

---

## What's in it

**Triathlon load balance**

- Weekly volume stacked by discipline, switchable between hours and effort
- Discipline balance against a reference 70.3 split (swim 22 / bike 45 / run 28 / strength 5)
- Fitness (42-day average) vs fatigue (7-day average), and form as the gap between them
- Ramp rate — acute:chronic workload ratio with the 0.8–1.3 steady band drawn in

**Pace & speed trends**

- Every session as pace over time, point area scaled by distance, with a least-squares
  trend and a 7-session rolling median. The r² is shown so a weak fit reads as weak.
- Optional flat-equivalent pace that adjusts for elevation gain
- Personal bests by distance benchmark, as a step line of when each best was set

**Consistency & recovery**

- Calendar heatmap of daily effort, binned by quintile; click a day to open it
- Streaks, rest days, double days, sessions per week
- Training time by day of week, and session start times by discipline (the two humps
  are your morning/evening doubles)

**Every session**

- Sortable, searchable table of all activities
- Click any row for the full record, with each metric placed as a percentile against
  your other sessions in the same discipline

Everything is scoped by one filter row: date range, discipline chips, and units.
Charts have a table view under a disclosure so no value is hover-only.

---

## How effort is calculated

Strava's **Relative Effort** is the load currency, used as-is wherever it exists
(259 of 359 sessions). It's absent for all strength work and 14 untracked swims, so
those are estimated from duration at your own median effort-per-minute for that
discipline; strength uses a fixed low rate of 0.15/min since there's nothing to
calibrate against. Every estimated value is marked **est.** in the UI and contributes
about 6% of total load.

Fitness and fatigue are exponentially-weighted averages of daily load with 42-day and
7-day time constants. They warm up over your full history, not just the visible
window, so the first day on screen isn't artificially zero.

Elevation-adjusted paces are approximations, labelled as such.

---

## Layout

```
src/lib/metrics.js      all the analytics — grouping, load model, fitness, trends
src/lib/format.js       units, pace conversion, date handling
src/lib/data.js         Supabase client with snapshot fallback
src/components/         chart kit + the four analysis areas
scripts/normalize.mjs   raw Strava JSON → flat rows
scripts/load.mjs        upsert into Supabase
scripts/verify.mjs      60 assertions over the real data
supabase/schema.sql     table, indexes, RLS policy, daily view
data/activities.json    the raw six-month pull
public/activities.json  normalized snapshot the site falls back to
```

Run `node scripts/verify.mjs` any time to re-check the pipeline. It asserts totals
against the raw payload, checks the fitness model converges correctly, validates the
pace conversions against a known race, and confirms the best-pace progressions are
monotonic.

## Refreshing the data

`data/activities.json` is a point-in-time pull. To extend it, append new activities
in the same shape and re-run `npm run sync`. The natural next step is a small Strava
OAuth job that appends new activities on a schedule and calls the same loader.

## Notes

- The anon key is read-only by policy and safe in the browser bundle. The service
  role key is only read by `scripts/load.mjs` and is not prefixed `VITE_`, so it never
  reaches the client. `.env` is gitignored.
- Colours: each discipline holds one hue everywhere and never swaps. The palette is
  validated for colour-blind separation in both light and dark mode.
- Dark mode follows your OS and can be overridden with the toggle in the header.
