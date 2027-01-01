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
- Deployed `veyra-spotify-oauth` as ACTIVE v5 with `verify_jwt=false`. The `/start` route creates a one-time random state, stores only its SHA-256 hash with a 10-minute expiry, sets a Secure/HttpOnly/SameSite=Lax callback cookie, and redirects directly to Spotify (no hosted HTML landing page). Callback outcomes use plain-text or JSON responses, avoiding Supabase's hosted HTML response rewrite. The callback checks browser-bound state, exchanges the code server-side, verifies `user-read-recently-played`, verifies the Spotify account, and stores the AES-GCM-encrypted refresh token. OAuth was completed successfully on 30 Dec 2026: one credential row exists, one state was consumed, no live state remains, and the stored scope is `user-read-recently-played`.
- OAuth secrets are configured and end-to-end authorisation is verified. The credential row belongs to the connected Spotify account (display name `david`); the encrypted token payload contains both IV and ciphertext fields. No plaintext token was queried or exposed.
- Capture worker changes now read and rotate the encrypted credential from the new vault table. Capture worker remains undeployed.

## Remaining rollout order
1. Create the Spotify Developer app and register the exact callback URI in `CAPTURE_POLLER.md`.
2. Set `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `TOKEN_KEY`, and `POLL_SECRET` through Supabase Function Secrets.
3. OAuth is completed; verify token decryption/refresh with a controlled capture-worker test before deployment.
4. Complete CI for the production-synced OAuth source and capture worker, then deploy `veyra-capture` only after scheduler readiness.
5. Enable and verify `pg_cron` and `pg_net`, including the effective background-worker timeout, then schedule every 10 minutes.
6. Run beside Make for 48 hours and compare completeness, duplicates, late plays and failures.
7. Switch off Make capture only after the comparison is clean.

Rollback: unschedule `veyra-capture` and keep or re-enable Make. Do not remove the capture lease table during rollback; it is coordination state and does not affect the existing Make writer.

## Remaining operational checks
- Verify worker-side decryption and refresh of the stored credential without exposing token material.
- Configure a scheduler with a proven execution timeout and verify the actual schedule.
- Existing Make capture remains active as the continuity path.
