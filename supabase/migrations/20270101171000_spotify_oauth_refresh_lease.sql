create or replace function public.veyra_rotate_spotify_refresh_token(
  p_lease_owner_id uuid,
  p_fencing_token bigint,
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
  if p_lease_owner_id is null or p_fencing_token is null or p_fencing_token < 1
     or p_expected_revision is null or p_expected_revision < 1
     or p_spotify_user_id is null
     or p_encrypted_refresh_token is null
     or pg_catalog.jsonb_typeof(p_encrypted_refresh_token) is distinct from 'object'
     or p_encrypted_refresh_token->>'iv' is null
     or p_encrypted_refresh_token->>'data' is null
     or p_updated_at is null then
    raise exception 'invalid Spotify token rotation arguments' using errcode = '22023';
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

revoke all on function public.veyra_rotate_spotify_refresh_token(bigint, text, jsonb, timestamptz)
  from public, anon, authenticated, service_role;
revoke all on function public.veyra_rotate_spotify_refresh_token(uuid, bigint, bigint, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.veyra_rotate_spotify_refresh_token(uuid, bigint, bigint, text, jsonb, timestamptz)
  to service_role;
