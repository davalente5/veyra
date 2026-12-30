# Release: capture v1 (draft, nothing applied)

One branch from `main` containing the capture stack (#4–#10, #18) and the checkpoint trigger fix (#12).

## Checked on this branch, 30 Dec 2026
- `node --test` capture suite: 63/63
- Lease race script on a local PostgreSQL 16: pass
- Monotonic checkpoint SQL test on a local PostgreSQL 16: pass
- PostgREST rehearsal: left to CI (needs Docker)

## Rollout order (each step needs David's approval)
1. Apply `20261230070610_capture_lease.sql`.
2. Apply `20261230123000_fix_monotonic_spotify_sync_checkpoint.sql`.
3. Create the Spotify developer app and get a refresh token; set the function secrets (see `CAPTURE_POLLER.md`).
4. Deploy `veyra-capture`.
5. Enable `pg_cron` and `pg_net`; schedule every 10 minutes.
6. Run beside Make for 48 hours and compare, then switch off Make capture.

Rollback: `select cron.unschedule('veyra-capture');` and keep or re-enable Make.

## Open before step 3
- No helper exists for the one-time Spotify authorisation.
- Since February 2026 a Spotify development-mode app needs its owner to have Premium. Confirm this first; without it the poller cannot be authorised and Make (or another source) has to stay.
