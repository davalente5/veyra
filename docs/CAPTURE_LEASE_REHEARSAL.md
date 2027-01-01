# Capture lease and fencing design

**Status: implemented in draft PR #8; not applied to the live Supabase project.** PR #7 contains the isolated PostgreSQL design rehearsal. PR #8 adds a CLI-generated migration and wires the capture worker to the lease RPCs.

## Why this exists

The earlier worker checked for an active run and inserted a run record in separate database requests. Two workers could pass that check at the same time. A transaction-scoped advisory lock cannot safely span the Spotify HTTP requests because the database transaction ends between requests.

The durable lease in `supabase/migrations/20261230070610_capture_lease.sql` is keyed to `veyra-capture` and carries an owner UUID, expiry, and monotonically increasing fencing token.

## Worker behaviour

1. Generate one owner UUID for the invocation.
2. Acquire the lease atomically before loading state, refreshing a Spotify token, or making Spotify requests.
3. A competing invocation receives no token and exits as `run_in_progress`.
4. Renew the lease before Spotify requests and before event/state work. The lease is 120 seconds by default.
5. Persist a rotated Spotify refresh token through the fenced state RPC before continuing.
6. Commit the final cursor and state through a database function that locks and validates the current lease row in the same transaction as the state upsert.
7. Release the lease in `finally`. If release fails, it expires automatically.

Acquisition retries use the same owner UUID. Repeating an acquisition for that same active owner returns the same fencing token, making a lost response safe to retry. A different owner can take over only after expiry, and that takeover increments the token.

## Database security

- The lease table has RLS enabled.
- Direct table privileges are revoked from `PUBLIC`, `anon`, and `authenticated`; only `service_role` receives the required table grants.
- RPC execution is revoked from `PUBLIC`, `anon`, and `authenticated`, and granted only to `service_role`.
- Functions use `SECURITY INVOKER` and an empty `search_path`; relations are schema-qualified.
- The state-commit RPC only accepts the `veyra_capture` state key.
- The migration file was created using `supabase migration new capture_lease` in an isolated GitHub Actions runner. The runner was not linked to a Supabase project and received no Supabase credentials.

## Validation

The PostgreSQL 17 rehearsal tests:
- two simultaneous owners competing for one lease;
- safe retry by the same owner;
- rejection of a competing owner while active;
- renewal only by the current owner and token;
- increasing fencing token after expiry;
- stale owner rejection for renewal, release, and state commit;
- successful state commit and release by the current owner.

The integration workflow also applies the actual generated migration to a separate, fresh PostgreSQL test database and runs the same checks as `service_role`. The Node capture regression suite checks the worker's lease integration, simultaneous pollers, lease expiry during a Spotify request, and existing event/cursor behaviour.

## Remaining limits and risks

- No production Supabase migration has been applied and no Edge Function has been deployed.
- The test database approximates the relevant Supabase roles/RLS grants; it is not a test against the live project's exact PostgREST configuration.
- Lease renewal is checked before long external work, but a process can still be suspended after Spotify rotates a refresh token and before the fenced database commit. Spotify and Postgres cannot participate in one atomic transaction. The short request timeout and renewable lease reduce this window but cannot eliminate it.
- Event inserts are idempotent but are not themselves part of the fenced state transaction. If a worker loses its lease during an insert, its cursor commit is rejected; a later run can safely deduplicate the event rows.
- This lease coordinates Veyra capture invocations only. It does not pause or alter the existing Make scenario.

## Next review

Review the migration against the actual Supabase project schema and role grants, then inspect Supabase security/performance advisors on a development branch if one is available at no cost. Only after explicit approval should anyone apply the migration or deploy the worker. Keep Make, production data, and backfills untouched until a separately approved cutover plan exists.
