-- LOCAL CI REHEARSAL ONLY. This is not a production migration.
-- Exercises the lease algorithm against real PostgreSQL; it does not touch Supabase.
create role service_role nologin bypassrls;
create role anon nologin;
create role authenticated nologin;

create table public.veyra_capture_leases (
  lease_key text primary key,
  owner_id uuid not null,
  fencing_token bigint not null check (fencing_token > 0),
  expires_at timestamptz not null,
  updated_at timestamptz not null default clock_timestamp()
);

create table public.flowforge_sync_state (
  state_key text primary key,
  state_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.veyra_capture_leases enable row level security;
alter table public.flowforge_sync_state enable row level security;
grant usage on schema public to service_role;
grant select, insert, update on public.veyra_capture_leases to service_role;
grant select, insert, update on public.flowforge_sync_state to service_role;

create or replace function public.veyra_acquire_capture_lease(
  p_lease_key text,
  p_owner_id uuid,
  p_ttl_seconds integer default 120
) returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_token bigint;
begin
  if p_lease_key is null or length(p_lease_key) = 0
     or p_owner_id is null or p_ttl_seconds is null or p_ttl_seconds < 10 or p_ttl_seconds > 900 then
    raise exception 'invalid lease arguments' using errcode = '22023';
  end if;

  insert into public.veyra_capture_leases as current_lease
    (lease_key, owner_id, fencing_token, expires_at, updated_at)
  values
    (p_lease_key, p_owner_id, 1,
     clock_timestamp() + make_interval(secs => p_ttl_seconds),
     clock_timestamp())
  on conflict (lease_key) do update
    set owner_id = excluded.owner_id,
        fencing_token = case
          when current_lease.owner_id = excluded.owner_id then current_lease.fencing_token
          else current_lease.fencing_token + 1
        end,
        expires_at = excluded.expires_at,
        updated_at = clock_timestamp()
    where current_lease.expires_at <= clock_timestamp()
       or current_lease.owner_id = excluded.owner_id
  returning fencing_token into v_token;

  return v_token;
end;
$$;

create or replace function public.veyra_renew_capture_lease(
  p_lease_key text,
  p_owner_id uuid,
  p_fencing_token bigint,
  p_ttl_seconds integer default 120
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_ttl_seconds is null or p_ttl_seconds < 10 or p_ttl_seconds > 900 then
    raise exception 'invalid lease ttl' using errcode = '22023';
  end if;

  update public.veyra_capture_leases
     set expires_at = clock_timestamp() + make_interval(secs => p_ttl_seconds),
         updated_at = clock_timestamp()
   where lease_key = p_lease_key
     and owner_id = p_owner_id
     and fencing_token = p_fencing_token
     and expires_at > clock_timestamp();

  return found;
end;
$$;

create or replace function public.veyra_commit_capture_state(
  p_lease_key text,
  p_owner_id uuid,
  p_fencing_token bigint,
  p_state_key text,
  p_state_value jsonb
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_state_key is distinct from 'veyra_capture' or p_state_value is null then
    raise exception 'invalid capture state arguments' using errcode = '22023';
  end if;

  perform 1
    from public.veyra_capture_leases
   where lease_key = p_lease_key
     and owner_id = p_owner_id
     and fencing_token = p_fencing_token
     and expires_at > clock_timestamp()
   for update;

  if not found then
    return false;
  end if;

  insert into public.flowforge_sync_state (state_key, state_value, updated_at)
  values ('veyra_capture', p_state_value, clock_timestamp())
  on conflict (state_key) do update
    set state_value = excluded.state_value,
        updated_at = excluded.updated_at;

  return true;
end;
$$;

create or replace function public.veyra_release_capture_lease(
  p_lease_key text,
  p_owner_id uuid,
  p_fencing_token bigint
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.veyra_capture_leases
     set expires_at = clock_timestamp(),
         updated_at = clock_timestamp()
   where lease_key = p_lease_key
     and owner_id = p_owner_id
     and fencing_token = p_fencing_token;

  return found;
end;
$$;

revoke all on function public.veyra_acquire_capture_lease(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.veyra_renew_capture_lease(text, uuid, bigint, integer) from public, anon, authenticated;
revoke all on function public.veyra_commit_capture_state(text, uuid, bigint, text, jsonb) from public, anon, authenticated;
revoke all on function public.veyra_release_capture_lease(text, uuid, bigint) from public, anon, authenticated;
grant execute on function public.veyra_acquire_capture_lease(text, uuid, integer) to service_role;
grant execute on function public.veyra_renew_capture_lease(text, uuid, bigint, integer) to service_role;
grant execute on function public.veyra_commit_capture_state(text, uuid, bigint, text, jsonb) to service_role;
grant execute on function public.veyra_release_capture_lease(text, uuid, bigint) to service_role;
