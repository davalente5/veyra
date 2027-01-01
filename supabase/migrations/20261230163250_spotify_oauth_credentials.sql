create table if not exists public.veyra_spotify_oauth_states (
  state_hash text primary key,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists veyra_spotify_oauth_states_expires_at_idx
  on public.veyra_spotify_oauth_states (expires_at);

create table if not exists public.veyra_spotify_credentials (
  singleton boolean primary key default true check (singleton),
  encrypted_refresh_token jsonb not null,
  spotify_user_id text not null,
  spotify_display_name text,
  granted_scope text not null,
  authorized_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.veyra_spotify_oauth_states enable row level security;
alter table public.veyra_spotify_credentials enable row level security;

revoke all on public.veyra_spotify_oauth_states from public, anon, authenticated;
revoke all on public.veyra_spotify_credentials from public, anon, authenticated;
grant select, insert, update, delete on public.veyra_spotify_oauth_states to service_role;
grant select, insert, update, delete on public.veyra_spotify_credentials to service_role;
