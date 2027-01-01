-- Additive only. One row per poll. Owner reads through server-side (service_role)
-- code only; no anon/authenticated access and no permissive policy.
create table if not exists public.veyra_playback_observations (
  observed_at timestamptz primary key default clock_timestamp(),
  played_at timestamptz not null,
  track_id text,
  track_name text not null,
  artist_names text not null,
  progress_ms integer,
  device_name text
);
alter table public.veyra_playback_observations enable row level security;
revoke all on public.veyra_playback_observations from anon, authenticated;
grant select, insert on public.veyra_playback_observations to service_role;
