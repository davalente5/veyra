alter table public.veyra_spotify_credentials
  add column if not exists credential_revision bigint not null default 1
  check (credential_revision > 0);

alter table public.veyra_spotify_oauth_states
  add column if not exists owner_user_id uuid,
  add column if not exists expected_credential_revision bigint,
  add column if not exists expected_spotify_user_id text;

create or replace function public.veyra_enroll_spotify_credential(
  p_lease_owner_id uuid,
  p_fencing_token bigint,
  p_expected_revision bigint,
  p_expected_spotify_user_id text,
  p_encrypted_refresh_token jsonb,
  p_spotify_user_id text,
  p_spotify_display_name text,
  p_granted_scope text,
  p_authorized_at timestamptz,
  p_updated_at timestamptz
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_changed boolean;
begin
  if p_lease_owner_id is null or p_fencing_token is null or p_fencing_token < 1
     or p_spotify_user_id is null or length(pg_catalog.btrim(p_spotify_user_id)) = 0
     or p_encrypted_refresh_token is null
     or pg_catalog.jsonb_typeof(p_encrypted_refresh_token) is distinct from 'object'
     or p_encrypted_refresh_token->>'iv' is null
     or p_encrypted_refresh_token->>'data' is null
     or p_granted_scope is null
     or p_authorized_at is null
     or p_updated_at is null then
    raise exception 'invalid Spotify credential arguments' using errcode = '22023';
  end if;

  perform 1
    from public.veyra_capture_leases
   where lease_key = 'veyra-capture'
     and owner_id = p_lease_owner_id
     and fencing_token = p_fencing_token
     and expires_at > pg_catalog.clock_timestamp()
   for update;

  if not found then
    return false;
  end if;

  if p_expected_revision is null then
    if p_expected_spotify_user_id is not null then
      raise exception 'invalid initial credential expectation' using errcode = '22023';
    end if;

    insert into public.veyra_spotify_credentials (
      singleton, encrypted_refresh_token, spotify_user_id, spotify_display_name,
      granted_scope, authorized_at, updated_at, credential_revision
    ) values (
      true, p_encrypted_refresh_token, p_spotify_user_id, p_spotify_display_name,
      p_granted_scope, p_authorized_at, p_updated_at, 1
    )
    on conflict (singleton) do nothing;
    v_changed := found;
  else
    if p_expected_revision < 1 or p_expected_spotify_user_id is null
       or p_expected_spotify_user_id is distinct from p_spotify_user_id then
      raise exception 'invalid credential revision expectation' using errcode = '22023';
    end if;

    update public.veyra_spotify_credentials
       set encrypted_refresh_token = p_encrypted_refresh_token,
           spotify_user_id = p_spotify_user_id,
           spotify_display_name = p_spotify_display_name,
           granted_scope = p_granted_scope,
           authorized_at = p_authorized_at,
           updated_at = p_updated_at,
           credential_revision = credential_revision + 1
     where singleton = true
       and credential_revision = p_expected_revision
       and spotify_user_id = p_expected_spotify_user_id;

    v_changed := found;
  end if;

  if v_changed then
    update public.flowforge_sync_state
       set state_value = coalesce(state_value, '{}'::jsonb) - 'needs_reauth',
           updated_at = pg_catalog.clock_timestamp()
     where state_key = 'veyra_capture';
  end if;

  return v_changed;
end;
$$;

create or replace function public.veyra_rotate_spotify_refresh_token(
  p_expected_revision bigint,
  p_spotify_user_id text,
  p_encrypted_refresh_token jsonb,
  p_updated_at timestamptz
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_expected_revision is null or p_expected_revision < 1
     or p_spotify_user_id is null
     or p_encrypted_refresh_token is null
     or pg_catalog.jsonb_typeof(p_encrypted_refresh_token) is distinct from 'object'
     or p_encrypted_refresh_token->>'iv' is null
     or p_encrypted_refresh_token->>'data' is null
     or p_updated_at is null then
    raise exception 'invalid Spotify token rotation arguments' using errcode = '22023';
  end if;

  update public.veyra_spotify_credentials
     set encrypted_refresh_token = p_encrypted_refresh_token,
         updated_at = p_updated_at,
         credential_revision = credential_revision + 1
   where singleton = true
     and credential_revision = p_expected_revision
     and spotify_user_id = p_spotify_user_id;

  return found;
end;
$$;

revoke all on function public.veyra_enroll_spotify_credential(uuid, bigint, bigint, text, jsonb, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.veyra_rotate_spotify_refresh_token(bigint, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.veyra_enroll_spotify_credential(uuid, bigint, bigint, text, jsonb, text, text, text, timestamptz, timestamptz) to service_role;
grant execute on function public.veyra_rotate_spotify_refresh_token(bigint, text, jsonb, timestamptz) to service_role;
