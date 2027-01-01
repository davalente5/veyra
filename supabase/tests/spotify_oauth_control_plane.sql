begin;

do $test$
begin
  if has_function_privilege(
    'anon',
    'public.veyra_enroll_spotify_credential(uuid,bigint,bigint,text,jsonb,text,text,text,timestamp with time zone,timestamp with time zone)',
    'EXECUTE'
  ) then
    raise exception 'anon must not execute credential enrollment';
  end if;
  if has_function_privilege(
    'authenticated',
    'public.veyra_rotate_spotify_refresh_token(uuid,bigint,bigint,text,jsonb,timestamp with time zone)',
    'EXECUTE'
  ) then
    raise exception 'authenticated must not execute refresh-token rotation';
  end if;
  if has_function_privilege(
    'service_role',
    'public.veyra_rotate_spotify_refresh_token(bigint,text,jsonb,timestamp with time zone)',
    'EXECUTE'
  ) then
    raise exception 'service_role must not execute unfenced refresh-token rotation';
  end if;
  if not has_function_privilege(
    'service_role',
    'public.veyra_rotate_spotify_refresh_token(uuid,bigint,bigint,text,jsonb,timestamp with time zone)',
    'EXECUTE'
  ) then
    raise exception 'service_role must execute lease-fenced refresh-token rotation';
  end if;
  if has_table_privilege('anon', 'public.veyra_spotify_credentials', 'SELECT')
     or has_table_privilege('authenticated', 'public.veyra_spotify_credentials', 'UPDATE') then
    raise exception 'untrusted roles must not access Spotify credentials';
  end if;
end
$test$;

set local role service_role;

do $test$
declare
  changed boolean;
  current_revision bigint;
  current_state jsonb;
  lease_owner uuid := '00000000-0000-4000-8000-000000000099';
  fencing_token bigint;
begin
  fencing_token := public.veyra_acquire_capture_lease('veyra-capture', lease_owner, 120);
  if fencing_token is null then
    raise exception 'test must acquire the capture lease';
  end if;

  insert into public.flowforge_sync_state(state_key, state_value)
  values ('veyra_capture', '{"cursor":"keep","needs_reauth":"old-token-hash"}'::jsonb);

  changed := public.veyra_enroll_spotify_credential(
    lease_owner, fencing_token, null, null, '{"iv":"test-iv","data":"test-data"}'::jsonb,
    'approved-account', 'Test', 'user-read-recently-played',
    clock_timestamp(), clock_timestamp()
  );
  if changed is distinct from true then
    raise exception 'initial credential enrollment should insert';
  end if;

  changed := public.veyra_enroll_spotify_credential(
    lease_owner, fencing_token, null, null, '{"iv":"stale-iv","data":"stale-data"}'::jsonb,
    'approved-account', 'Test', 'user-read-recently-played',
    clock_timestamp(), clock_timestamp()
  );
  if changed is distinct from false then
    raise exception 'stale initial enrollment must not replace a credential';
  end if;

  select state_value into strict current_state
    from public.flowforge_sync_state where state_key = 'veyra_capture';
  if current_state ? 'needs_reauth' or current_state->>'cursor' is distinct from 'keep' then
    raise exception 'successful enrollment must clear only the stale reauthorization marker';
  end if;

  changed := public.veyra_rotate_spotify_refresh_token(
    '00000000-0000-4000-8000-000000000098', fencing_token, 1, 'approved-account',
    '{"iv":"invalid-lease-iv","data":"invalid-lease-data"}'::jsonb, clock_timestamp()
  );
  if changed is distinct from false then
    raise exception 'refresh with a different lease owner must fail';
  end if;

  changed := public.veyra_rotate_spotify_refresh_token(
    lease_owner, fencing_token, 1, 'approved-account',
    '{"iv":"rotated-iv","data":"rotated-data"}'::jsonb, clock_timestamp()
  );
  if changed is distinct from true then
    raise exception 'current credential revision should rotate';
  end if;

  changed := public.veyra_rotate_spotify_refresh_token(
    lease_owner, fencing_token, 1, 'approved-account',
    '{"iv":"stale-iv","data":"stale-data"}'::jsonb, clock_timestamp()
  );
  if changed is distinct from false then
    raise exception 'stale refresh must not overwrite a newer revision';
  end if;

  changed := public.veyra_enroll_spotify_credential(
    lease_owner, fencing_token, 2, 'approved-account', '{"iv":"reconnected-iv","data":"reconnected-data"}'::jsonb,
    'approved-account', 'Test', 'user-read-recently-played',
    clock_timestamp(), clock_timestamp()
  );
  if changed is distinct from true then
    raise exception 'current reconnect revision should update';
  end if;

  begin
    perform public.veyra_enroll_spotify_credential(
      lease_owner, fencing_token, 3, 'approved-account', '{"iv":"wrong-account-iv","data":"wrong-account-data"}'::jsonb,
      'different-account', 'Test', 'user-read-recently-played',
      clock_timestamp(), clock_timestamp()
    );
    raise exception 'credential enrollment must not switch Spotify accounts';
  exception when invalid_parameter_value then
    null;
  end;

  changed := public.veyra_enroll_spotify_credential(
    lease_owner, fencing_token, 2, 'approved-account', '{"iv":"stale-iv","data":"stale-data"}'::jsonb,
    'approved-account', 'Test', 'user-read-recently-played',
    clock_timestamp(), clock_timestamp()
  );
  if changed is distinct from false then
    raise exception 'stale reconnect must not overwrite a newer revision';
  end if;

  select credential_revision into current_revision
    from public.veyra_spotify_credentials where singleton = true;
  if current_revision is distinct from 3 then
    raise exception 'credential revision should increase only on successful writes';
  end if;

  if public.veyra_release_capture_lease('veyra-capture', lease_owner, fencing_token) is distinct from true then
    raise exception 'test lease should release';
  end if;

  changed := public.veyra_rotate_spotify_refresh_token(
    lease_owner, fencing_token, 3, 'approved-account',
    '{"iv":"expired-lease-iv","data":"expired-lease-data"}'::jsonb, clock_timestamp()
  );
  if changed is distinct from false then
    raise exception 'refresh after lease release must not write';
  end if;

  select credential_revision into current_revision
    from public.veyra_spotify_credentials where singleton = true;
  if current_revision is distinct from 3 then
    raise exception 'expired lease must not change credential revision';
  end if;
end
$test$;

rollback;
