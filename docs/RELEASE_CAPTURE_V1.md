# Release: capture v1 (draft, capture worker not deployed)

One branch from `main` containing the capture stack (#4–#10, #18) and the checkpoint trigger fix (#12).

## Verified on 30 Dec 2026
- `node --test` capture suite: 63/63 passed in GitHub Actions.
- Lease race script on local PostgreSQL 16: passed.
- Monotonic checkpoint SQL test on local PostgreSQL 16: passed.
- Real-handler PostgREST rehearsal in GitHub Actions: passed.
- The production monotonic checkpoint migration was applied at 2026-12-30 15:06:44 UTC and verified. Its repository filename is `20261230150644_fix_monotonic_spotify_sync_checkpoint.sql`, matching the recorded production migration version.
- The capture lease migration was applied to production on 2026-12-30 at 15:22:58 UTC and verified. Production migration version: `20261230152258`.
- The lease table has RLS enabled, zero rows, no anon/authenticated table access or RPC execution, and service_role-only table/RPC privileges.
- The capture Edge Function has **not** been deployed.

## Remaining rollout order
1. Create and authorise the Spotify developer app; obtain a refresh token and set the function secrets (see `CAPTURE_POLLER.md`).
2. Deploy `veyra-capture` with the poll-secret authentication configuration.
3. Enable and verify `pg_cron` and `pg_net`, including the effective background-worker timeout, then schedule every 10 minutes.
4. Run beside Make for 48 hours and compare completeness, duplicates, late plays and failures.
5. Switch off Make capture only after the comparison is clean.

Rollback: unschedule `veyra-capture` and keep or re-enable Make. Do not remove the capture lease table during rollback; it is coordination state and does not affect the existing Make writer.

## Open before Spotify authorisation
- No helper exists for the one-time Spotify authorisation.
- Confirm the current Spotify developer-mode eligibility and Premium requirement before attempting setup. Without an eligible app and valid refresh token, the poller cannot be authorised and Make (or another source) must stay active.
