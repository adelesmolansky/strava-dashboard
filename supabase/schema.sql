-- ─────────────────────────────────────────────────────────────
--  Strava dashboard — Supabase schema
--  Run this once in the Supabase SQL Editor (Dashboard → SQL Editor → New query)
-- ─────────────────────────────────────────────────────────────

create table if not exists public.strava_activities (
  id                bigint primary key,
  name              text        not null,
  description       text,
  sport_type        text        not null,
  -- Strava returns wall-clock local time; store naive so "07:00 run" stays 07:00
  start_local       timestamp   not null,
  gear_id           text,
  is_commute        boolean     not null default false,
  is_trainer        boolean     not null default false,

  -- all metric, exactly as Strava returns them
  distance_m        double precision not null default 0,
  moving_time_s     integer          not null default 0,
  elapsed_time_s    integer          not null default 0,
  elevation_gain_m  double precision not null default 0,
  avg_speed_mps     double precision,
  max_speed_mps     double precision,

  relative_effort   integer,
  total_calories    integer,
  avg_cadence       double precision,
  kudos_count       integer     not null default 0,
  achievement_count integer     not null default 0,
  pr_count          integer     not null default 0,

  raw               jsonb,
  synced_at         timestamptz not null default now()
);

create index if not exists strava_activities_start_local_idx
  on public.strava_activities (start_local desc);
create index if not exists strava_activities_sport_type_idx
  on public.strava_activities (sport_type);
create index if not exists strava_activities_sport_start_idx
  on public.strava_activities (sport_type, start_local desc);

-- ── Row level security ───────────────────────────────────────
-- This is your own training data on a personal dashboard, so the anon key
-- gets read-only access. Writes require the service_role key, which only
-- the loader script uses and which must never reach the browser.
alter table public.strava_activities enable row level security;

drop policy if exists "anon can read activities" on public.strava_activities;
create policy "anon can read activities"
  on public.strava_activities
  for select
  to anon
  using (true);

-- If you would rather keep the data private, comment the policy above out and
-- add Supabase Auth; the dashboard will then need a signed-in session.

-- ── Convenience view: one row per day, per sport ─────────────
create or replace view public.strava_daily as
select
  (start_local at time zone 'UTC')::date as day,
  sport_type,
  count(*)                       as sessions,
  sum(distance_m)                as distance_m,
  sum(moving_time_s)             as moving_time_s,
  sum(elevation_gain_m)          as elevation_gain_m,
  sum(coalesce(relative_effort, 0)) as relative_effort
from public.strava_activities
group by 1, 2;
