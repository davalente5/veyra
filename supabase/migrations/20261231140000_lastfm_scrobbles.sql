-- Additive only; server-side (service_role) access only.
-- Rollback: select cron.unschedule('veyra-lastfm'); drop table public.veyra_lastfm_scrobbles;
create table if not exists public.veyra_lastfm_scrobbles (
  scrobbled_at timestamptz not null,
  artist_name text not null,
  track_name text not null,
  album_name text,
  received_at timestamptz not null default now(),
  primary key (scrobbled_at, artist_name, track_name)
);
alter table public.veyra_lastfm_scrobbles enable row level security;
revoke all on public.veyra_lastfm_scrobbles from anon, authenticated;
grant select, insert on public.veyra_lastfm_scrobbles to service_role;
