-- LOCAL TEST REPLICA ONLY. Not a migration: never run this against FlowForge.
-- Mirrors the live columns, keys, check and state trigger as read on 2026-12-30.
create role service_role nologin bypassrls;
create table public.listening_events (
  id bigint generated always as identity primary key,
  event_key text not null unique, played_at timestamptz not null,
  track_uri text, track_name text, artist_name text, album_name text, ms_played integer,
  source text not null check (source in ('spotify_extended_history','spotify_recently_played','manual_import','other')),
  platform text, reason_start text, reason_end text, shuffle boolean, skipped boolean, offline boolean,
  private_session boolean, raw_event jsonb not null default '{}', ingested_at timestamptz not null default now(),
  dedupe_key text
);
create unique index listening_events_dedupe_key_uidx on public.listening_events (dedupe_key);
create table public.flowforge_sync_runs (
  id bigint generated always as identity primary key,
  source text not null, status text not null default 'running', started_at timestamptz not null default now(),
  finished_at timestamptz, fetched_count integer not null default 0, inserted_count integer not null default 0,
  duplicate_count integer not null default 0, oldest_played_at timestamptz, newest_played_at timestamptz,
  error_message text, metadata jsonb not null default '{}'
);
create table public.flowforge_sync_state (
  state_key text primary key, state_value jsonb not null default '{}', updated_at timestamptz not null default now()
);
create function public.track_veyra_recent_played_state() returns trigger language plpgsql security definer
set search_path to 'public', 'pg_temp' as $$
begin
  if new.source = 'spotify_recently_played' then
    insert into flowforge_sync_state(state_key, state_value, updated_at)
    values ('spotify_recently_played', jsonb_build_object('last_event_key', new.event_key, 'captured_events', 1), now())
    on conflict (state_key) do update set state_value = jsonb_build_object('last_event_key', new.event_key,
      'captured_events', coalesce((flowforge_sync_state.state_value->>'captured_events')::bigint, 0) + 1), updated_at = now();
  end if;
  return new;
end $$;
create trigger trg_veyra_recent_played_state after insert on public.listening_events
  for each row execute function public.track_veyra_recent_played_state();
alter table public.listening_events enable row level security;
alter table public.flowforge_sync_runs enable row level security;
alter table public.flowforge_sync_state enable row level security;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

create table public.veyra_spotify_credentials (
  singleton boolean primary key default true check (singleton),
  encrypted_refresh_token jsonb not null,
  spotify_user_id text not null,
  spotify_display_name text,
  granted_scope text not null,
  authorized_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.veyra_spotify_credentials enable row level security;
grant all on public.veyra_spotify_credentials to service_role;
