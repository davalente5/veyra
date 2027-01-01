-- Scratch database only. The function is a snapshot of the live definition read on 2026-12-30.
\set ON_ERROR_STOP on
create table public.listening_events (id bigint generated always as identity primary key, event_key text unique, dedupe_key text unique,
  played_at timestamptz not null, track_uri text, track_name text, artist_name text, album_name text, source text, raw_event jsonb);
create function public.ingest_spotify_recently_played(events jsonb) returns jsonb language plpgsql set search_path to 'public' as $$
declare fetched_count integer; inserted_count integer;
begin
  if jsonb_typeof(events) <> 'array' then raise exception 'events must be a JSON array'; end if;
  fetched_count := jsonb_array_length(events);
  insert into public.listening_events (event_key, dedupe_key, played_at, track_uri, track_name, artist_name, album_name, source, raw_event)
  select (item->>'played_at') || '|' || (item->'track'->>'uri'), (item->>'played_at') || '|' || (item->'track'->>'uri'),
    (item->>'played_at')::timestamptz, item->'track'->>'uri', item->'track'->>'name', a.artist_name, item->'track'->'album'->>'name', 'spotify_recently_played', item
  from jsonb_array_elements(events) as e(item)
  cross join lateral (select string_agg(x.artist->>'name', ', ' order by x.ordinality) as artist_name
    from jsonb_array_elements(coalesce(item->'track'->'artists', '[]'::jsonb)) with ordinality as x(artist, ordinality)) as a
  where nullif(item->>'played_at', '') is not null and nullif(item->'track'->>'uri', '') is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics inserted_count = row_count;
  return jsonb_build_object('fetched', fetched_count, 'inserted', inserted_count, 'duplicates_or_invalid', fetched_count - inserted_count);
end; $$;

-- A row as the current per-play scenario writes it.
insert into listening_events (event_key, dedupe_key, played_at, track_uri, source) values
  ('2026-12-30T06:00:00.000Z|spotify:track:a', '2026-12-30T06:00:00.000Z|spotify:track:a', '2026-12-30T06:00:00.000Z', 'spotify:track:a', 'spotify_recently_played');

create function pg_temp.item(at text, id text) returns jsonb language sql as
  $$ select jsonb_build_object('played_at', at, 'track', jsonb_build_object('uri', 'spotify:track:' || id, 'name', id, 'artists', '[{"name":"A"},{"name":"B"}]'::jsonb, 'album', '{"name":"x"}'::jsonb)) $$;

do $$
declare batch jsonb := jsonb_build_array(
  pg_temp.item('2026-12-30T06:00:00.000Z','a'),           -- already stored
  pg_temp.item('2026-12-30T06:03:00.000Z','b'),
  pg_temp.item('2026-12-30T06:03:00.000Z','b'),           -- repeated in one batch
  pg_temp.item('2026-12-30T06:03:00.000Z','c'),           -- tie, other track
  '{"played_at":"2026-12-30T06:05:00.000Z","track":null}'::jsonb);
begin
  assert ingest_spotify_recently_played(batch)->>'inserted' = '2', 'first run';
  assert ingest_spotify_recently_played(batch)->>'inserted' = '0', 'replay';
  assert ingest_spotify_recently_played('[]')->>'inserted' = '0', 'empty';
  assert (select artist_name from listening_events where track_name = 'b') = 'A, B', 'artist order';
  begin
    perform ingest_spotify_recently_played(jsonb_build_array(pg_temp.item('2026-12-30T07:00:00.000Z','d'), pg_temp.item('not a date','e')));
    raise exception 'bad batch was accepted';
  exception when invalid_datetime_format then null;
  end;
  assert (select count(*) from listening_events) = 3, 'bad batch must store nothing';
  raise notice 'PASS: all ingest checks';
end $$;

-- Checkpoint trigger (simplified from the live one): the last inserted row wins.
create table public.flowforge_sync_state (state_key text primary key, last_played_at timestamptz not null);
create function public.track_state() returns trigger language plpgsql as $$
begin
  insert into flowforge_sync_state values ('spotify_recently_played', new.played_at)
    on conflict (state_key) do update set last_played_at = excluded.last_played_at;
  return new;
end $$;
create trigger trg_state after insert on listening_events for each row execute function track_state();

do $$
declare newest_first jsonb := jsonb_build_array(
  pg_temp.item('2026-12-30T10:00:00.000Z','n'), pg_temp.item('2026-12-30T09:00:00.000Z','m'));
  oldest_first jsonb;
begin
  begin
    perform ingest_spotify_recently_played(newest_first);
    assert (select last_played_at from flowforge_sync_state) = '2026-12-30T09:00:00Z', 'unsorted batch moves checkpoint to oldest';
    raise exception 'undo';
  exception when raise_exception then null;
  end;
  select jsonb_agg(x order by x->>'played_at') into oldest_first from jsonb_array_elements(newest_first) x;
  perform ingest_spotify_recently_played(oldest_first);
  assert (select last_played_at from flowforge_sync_state) = '2026-12-30T10:00:00Z', 'sorted batch keeps newest';
  raise notice 'PASS: checkpoint ordering';
end $$;
