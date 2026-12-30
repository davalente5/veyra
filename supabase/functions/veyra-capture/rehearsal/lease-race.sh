#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"

if [[ "${SKIP_SCHEMA_SETUP:-0}" != "1" ]]; then
  psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f supabase/functions/veyra-capture/rehearsal/lease.sql
fi

psql_query() {
  local query="$1"
  if [[ "${PSQL_ROLE:-}" == "service_role" ]]; then
    psql "$DATABASE_URL" -XAtqc "SET ROLE service_role; $query"
  else
    psql "$DATABASE_URL" -XAtqc "$query"
  fi
}

owner_a='00000000-0000-4000-8000-00000000000a'
owner_b='00000000-0000-4000-8000-00000000000b'
owner_c='00000000-0000-4000-8000-00000000000c'

# Start two independent database sessions together. Exactly one must acquire.
(psql_query "select coalesce(public.veyra_acquire_capture_lease('veyra-capture', '$owner_a', 120), -1)" > /tmp/lease-a.out) &
pid_a=$!
(psql_query "select coalesce(public.veyra_acquire_capture_lease('veyra-capture', '$owner_b', 120), -1)" > /tmp/lease-b.out) &
pid_b=$!
wait "$pid_a"
wait "$pid_b"

token_a="$(cat /tmp/lease-a.out)"
token_b="$(cat /tmp/lease-b.out)"
wins=0
if [[ "$token_a" -gt 0 ]]; then wins=$((wins + 1)); winner="$owner_a"; winner_token="$token_a"; stale="$owner_a"; stale_token="$token_a"; fi
if [[ "$token_b" -gt 0 ]]; then wins=$((wins + 1)); winner="$owner_b"; winner_token="$token_b"; stale="$owner_b"; stale_token="$token_b"; fi
if [[ "$wins" -ne 1 ]]; then
  echo "FAIL: expected exactly one winner; owner A=$token_a owner B=$token_b"
  exit 1
fi
echo "PASS: exactly one of two simultaneous owners acquired the lease"

# Retrying acquisition with the same owner is safe and preserves its fencing token.
retry_token="$(psql_query "select public.veyra_acquire_capture_lease('veyra-capture', '$stale', 120)")"
if [[ "$retry_token" != "$winner_token" ]]; then echo "FAIL: same-owner retry changed the fencing token"; exit 1; fi
echo "PASS: same-owner acquisition retry is idempotent"

# The current owner can renew; a different owner and a stale token cannot.
renewed="$(psql_query "select public.veyra_renew_capture_lease('veyra-capture', '$stale', $stale_token, 120)")"
if [[ "$renewed" != "t" ]]; then echo "FAIL: current owner could not renew"; exit 1; fi
not_renewed="$(psql_query "select public.veyra_renew_capture_lease('veyra-capture', '$owner_c', $stale_token, 120)")"
if [[ "$not_renewed" != "f" ]]; then echo "FAIL: different owner renewed lease"; exit 1; fi
echo "PASS: renewal requires the current owner and fencing token"

# A third owner cannot take a lease that has not expired.
blocked="$(psql_query "select coalesce(public.veyra_acquire_capture_lease('veyra-capture', '$owner_c', 120), -1)")"
if [[ "$blocked" != "-1" ]]; then echo "FAIL: active lease was stolen (token $blocked)"; exit 1; fi
echo "PASS: active lease rejects a competing owner"

# Expire it in the test database, then acquire again. The fencing token must increase.
psql_query "update public.veyra_capture_leases set expires_at = clock_timestamp() - interval '1 second' where lease_key = 'veyra-capture'"
next_token="$(psql_query "select public.veyra_acquire_capture_lease('veyra-capture', '$owner_c', 120)")"
if [[ "$next_token" -le "$winner_token" ]]; then echo "FAIL: fencing token did not increase"; exit 1; fi
echo "PASS: reacquisition increases the fencing token"

# Old owner cannot renew, release, or commit after a newer owner acquired.
stale_renew="$(psql_query "select public.veyra_renew_capture_lease('veyra-capture', '$stale', $stale_token, 120)")"
if [[ "$stale_renew" != "f" ]]; then echo "FAIL: stale owner renewed the lease"; exit 1; fi
stale_release="$(psql_query "select public.veyra_release_capture_lease('veyra-capture', '$stale', $stale_token)")"
if [[ "$stale_release" != "f" ]]; then echo "FAIL: stale owner released the newer lease"; exit 1; fi
stale_commit="$(psql_query "select public.veyra_commit_capture_state('veyra-capture', '$stale', $stale_token, 'veyra_capture', '{\"cursor\":\"stale\"}'::jsonb)")"
if [[ "$stale_commit" != "f" ]]; then echo "FAIL: stale owner was allowed to commit"; exit 1; fi
echo "PASS: stale owner cannot renew, release, or overwrite saved state"

fresh_commit="$(psql_query "select public.veyra_commit_capture_state('veyra-capture', '$owner_c', $next_token, 'veyra_capture', '{\"cursor\":\"fresh\"}'::jsonb)")"
if [[ "$fresh_commit" != "t" ]]; then echo "FAIL: current lease owner could not commit"; exit 1; fi
saved="$(psql_query "select state_value->>'cursor' from public.flowforge_sync_state where state_key='veyra_capture'")"
if [[ "$saved" != "fresh" ]]; then echo "FAIL: expected fresh cursor, got $saved"; exit 1; fi
echo "PASS: current owner can commit state"

# A lease that expires after events are inserted but before the commit must not move the cursor,
# even when nobody else has taken the lease yet.
psql_query "update public.veyra_capture_leases set expires_at = clock_timestamp() - interval '1 second' where lease_key = 'veyra-capture'"
late_commit="$(psql_query "select public.veyra_commit_capture_state('veyra-capture', '$owner_c', $next_token, 'veyra_capture', '{\"cursor\":\"late\"}'::jsonb)")"
if [[ "$late_commit" != "f" ]]; then echo "FAIL: expired lease was allowed to commit"; exit 1; fi
kept="$(psql_query "select state_value->>'cursor' from public.flowforge_sync_state where state_key='veyra_capture'")"
if [[ "$kept" != "fresh" ]]; then echo "FAIL: expired commit changed the cursor to $kept"; exit 1; fi
next_token="$(psql_query "select public.veyra_acquire_capture_lease('veyra-capture', '$owner_c', 120)")"
echo "PASS: expired owner cannot commit before anyone takes over"

release="$(psql_query "select public.veyra_release_capture_lease('veyra-capture', '$owner_c', $next_token)")"
if [[ "$release" != "t" ]]; then echo "FAIL: current owner could not release lease"; exit 1; fi
echo "PASS: current owner can release its own lease"
