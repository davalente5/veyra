-- Additive only. Server-side (service_role) access; no anon/authenticated access.
create table if not exists public.veyra_listenbrainz_listens (
  listened_at timestamptz not null,
  track_name text not null,
  artist_name text not null,
  spotify_url text,
  primary key (listened_at, track_name, artist_name)
);
alter table public.veyra_listenbrainz_listens enable row level security;
revoke all on public.veyra_listenbrainz_listens from anon, authenticated;
grant select, insert on public.veyra_listenbrainz_listens to service_role;
