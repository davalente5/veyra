# Capture lease design rehearsal

**Status: isolated PostgreSQL test harness only. Not a Supabase migration and not wired into the live capture function.**

## Why this exists

The capture worker currently checks for an active run and inserts a run record in separate database requests. Two workers can pass that check at the same time. A normal transaction-scoped lock is not suitable across Spotify HTTP requests because the database transaction ends between requests.

This rehearsal tests a durable lease row with a monotonically increasing fencing token:

1. A worker acquires the lease with one atomic `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE expires_at <= clock_timestamp() RETURNING fencing_token`.
2. While its lease is active, a competing worker receives no token.
3. The current owner can renew an unexpired lease; another owner or an old fencing token cannot.
4. After expiry, a new owner can acquire the lease, and the fencing token increases.
5. Every saved-state write must check the owner, token, and unexpired lease in the same database transaction that writes the checkpoint.
6. A stale worker must not be able to save an old cursor or token after a newer worker has taken over.
7. A worker may release only the lease identified by its own owner ID and fencing token.

## Safety properties in this rehearsal

- Uses a separate PostgreSQL test database in GitHub Actions.
- Creates only test tables and functions in that ephemeral database.
- Uses `SECURITY INVOKER`; no broad privileged function.
- Enables RLS and grants only the test `service_role` access.
- Explicitly revokes function execution from `PUBLIC`, `anon`, and `authenticated`.
- Does not connect to Supabase, Make, Spotify, or any production service.

## What it does not prove

- It does not yet integrate the lease with `capture.mjs`.
- It does not test Edge Function scheduling, lease renewal under slow Spotify responses, or production PostgREST permissions.
- It does not replace a reviewed Supabase migration.
- It does not authorize schema changes, deployment, Make cutover, or backfill.

## Next implementation after the rehearsal passes

Integrate acquisition before token refresh or Spotify requests; renew before long external operations; and replace every ordinary state upsert with a fenced RPC. Ensure token rotation is persisted through the same fenced commit. Add tests for expiry during a slow request, renewal failure, release after failure, and stale worker attempts to overwrite a newer cursor. Generate the real migration using the Supabase CLI, inspect grants/RLS/advisors, then keep it in a separate draft PR for owner review. Never apply it to the live project without approval.
