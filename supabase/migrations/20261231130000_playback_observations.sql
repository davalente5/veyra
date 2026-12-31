-- Additive only. Rollback: select cron.unschedule('veyra-observe'); then drop the table.
create table if not exists public.veyra_playback_observations (
  observed_at timestamptz primary key,
  track_id text,
  track_name text not null,
  artist_names text not null,
  progress_ms integer,
  device_name text
);
alter table public.veyra_playback_observations enable row level security;
revoke all on public.veyra_playback_observations from anon, authenticated;
grant select, insert on public.veyra_playback_observations to service_role;
