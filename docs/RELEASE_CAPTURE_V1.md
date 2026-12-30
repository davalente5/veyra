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
- Added production OAuth state and encrypted credential tables in migration `20261230163250_spotify_oauth_credentials.sql`. Both have RLS enabled; anon/authenticated have no table privileges; service_role has the required access.
- Deployed `veyra-spotify-oauth` as ACTIVE v2 with `verify_jwt=false`. Its callback uses one-time hashed state, a browser-bound CSRF cookie/form, checks the granted `user-read-recently-played` scope, verifies the Spotify account, and encrypts the refresh token with AES-GCM before storing it.
- The OAuth endpoint is deployed but not configured: `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, and `TOKEN_KEY` still need to be entered as Edge Function secrets. OAuth has not yet been exercised end-to-end.
- Capture worker changes now read and rotate the encrypted credential from the new vault table. Capture worker remains undeployed.

## Remaining rollout order
1. Create the Spotify Developer app and register the exact callback URI in `CAPTURE_POLLER.md`.
2. Set `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `TOKEN_KEY`, and `POLL_SECRET` through Supabase Function Secrets.
3. Complete OAuth at the deployed `veyra-spotify-oauth/start` endpoint and verify the encrypted credential row.
4. Complete CI for the OAuth-vault changes, then deploy `veyra-capture`.
5. Enable and verify `pg_cron` and `pg_net`, including the effective background-worker timeout, then schedule every 10 minutes.
6. Run beside Make for 48 hours and compare completeness, duplicates, late plays and failures.
7. Switch off Make capture only after the comparison is clean.

Rollback: unschedule `veyra-capture` and keep or re-enable Make. Do not remove the capture lease table during rollback; it is coordination state and does not affect the existing Make writer.

## Open before Spotify authorisation
- No helper exists for the one-time Spotify authorisation.
- Confirm the current Spotify developer-mode eligibility and Premium requirement before attempting setup. Without an eligible app and valid refresh token, the poller cannot be authorised and Make (or another source) must stay active.
