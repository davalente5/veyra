# Veyra project status

Last checked: 2026-12-29

## Purpose
Veyra is a private Spotify listening-history archive and analytics dashboard. The goal is to preserve raw listening events, import the user's Extended Streaming History, continuously capture newer plays, and provide reliable listening analytics.

## Existing infrastructure
- Supabase project: `FlowForge` (`vtgulubfqowbbsafpigh`, `ap-south-1`). Preserve this existing project and database.
- `public.listening_events` is the main event table. Row-level security is enabled; public, anonymous, and authenticated access must remain restricted.
- Supporting tables: `flowforge_sync_runs`, `flowforge_sync_state`, and `flowforge_import_batches`.
- `pg_cron` and `pg_net` are installed.
- No Supabase Edge Functions are deployed yet.

## Historical archive
- Extended Streaming History export: 263,511 records, dated 2022-04-25 through 2026-12-27.
- Prepared CSV: 66,768,339 bytes; SHA-256 `b2b5f3709d7dc0228e5fe2bc5c7554115e15e29b4864d49829e393077d0d5be0`.
- Import batch `4dade323-3fe0-432e-92c6-fa186b5bee0a` remains `pending`: 263,511 expected, 0 imported. Historical import is not complete.
- CSV-to-database transfer is currently blocked because the available Dropbox upload connector only accepts a file attached to the current conversation, not a Library file path. Supabase SQL tools do not provide a client-side bulk CSV upload path. Do not claim the archive is imported.
- Import identity strategy preserves every archive row with a unique `event_key`; `dedupe_key` is set only for the first timestamp/content-URI occurrence. 602 ambiguous collision/missing-URI rows retain a null dedupe key.

## Spotify capture
- Make scenario `7632594` (Live Spotify Capture) is active. Its polling interval was changed from 15 minutes to 60 minutes on 2026-12-29 to keep polling within Make Free's 1,000-credit monthly allowance.
- Make scenario `7635142` (Spotify Gap Backfill) is active and runs on demand.
- Both Make connections (Spotify and Supabase) report healthy.
- Backfill from the archive's newest timestamp (`2026-12-27T23:13:14Z`) fetched 12 records, inserted 0 because all 12 were already present. A second call fetched 0. No additional gap records were recovered.
- Current `listening_events` count is 12, all from `spotify_recently_played`, covering `2026-12-28T13:18:23.795Z` through `2026-12-29T09:26:06.724Z`.
- The live capture scenario's last inspected run executed only the Spotify trigger. Successful scenario status alone does not prove Supabase insertion. A new controlled insert test is still required.
- The polling trigger has a Make warning that its starting position has not been explicitly set. Review its starting-position choice in Make before resetting or reactivating it.

## Remaining work
1. Transfer the prepared CSV into an ingestion path that can reach Supabase, then import and reconcile all 263,511 rows.
2. Verify that live Spotify capture inserts new rows and handles duplicate delivery correctly.
3. Add durable sync cursor/run logging and monitor failures within free-plan limits.
4. Build the private dashboard and analytics on the existing Supabase project.
5. Configure one free hosting target and verify deployment.
6. Add backup and restore procedures.

## Guardrails
- Do not expose Supabase service-role credentials or other secrets.
- Do not weaken row-level security.
- Do not create a second database or enable Lovable Cloud Database.
- Preserve raw events and avoid destructive migrations or imports without verification.
- Prefer free service tiers and monitor their limits.
- Distinguish implemented, tested, and pending work accurately.
