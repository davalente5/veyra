# Veyra project status

Last checked: 2026-12-29

## Purpose
Veyra is a private Spotify listening-history archive and analytics dashboard. The goal is to preserve raw listening events, import the user's Extended Streaming History, continuously capture newer plays, and provide reliable listening analytics.

## Existing infrastructure
- Supabase project: `FlowForge` (`vtgulubfqowbbsafpigh`, `ap-south-1`). Preserve this existing project and database.
- `public.listening_events` is the main event table. Row-level security is enabled; public, anonymous, and authenticated access remain restricted.
- Supporting tables: `flowforge_sync_runs`, `flowforge_sync_state`, and `flowforge_import_batches`.
- `pg_cron` and `pg_net` are installed.
- Supabase Edge Function `veyra-import-extended-history` is deployed and active (version 2, JWT verification enabled). It streams the CSV, maps the 16 prepared columns, uses idempotent `event_key` upserts, and reconciles the expected archive row count before marking the batch complete.
- Make on-demand scenario `7637737` (`Veyra | Historical Spotify Archive Import`) exists but is inactive pending a usable Dropbox transfer route.
- Make Dropbox connection authorization was initiated for the `dropbox:getFile` module; authorization is pending. The ChatGPT Dropbox connection and Make's Dropbox connection are separate.
- No Supabase Auth users exist yet. Do not add broad authenticated read policies or enable public signup just to make the dashboard work.

## Historical archive
- Extended Streaming History export: 263,511 records, dated 2022-04-25 through 2026-12-27.
- Canonical Dropbox file verified at `/Veyra/flowforge_historical_import.csv` (66,768,339 bytes).
- Dropbox content hash exactly matches all three attached local copies; expected SHA-256 `b2b5f3709d7dc0228e5fe2bc5c7554115e29b4864d49829e393077d0d5be0`.
- CSV has 263,511 data rows and the expected 16-column schema. `raw_event` correctly uses the database default `{}`.
- Import batch `4dade323-3fe0-432e-92c6-fa186b5bee0a` remains `pending`: 263,511 expected, 0 imported. Historical import is not complete.
- First server-side import attempt reached the Supabase Edge Function, but Dropbox returned HTTP 403 to the temporary download URL. No archive rows were inserted; the database still has only 12 recent-played rows.
- Make Free's active-scenario limit required temporarily deactivating gap backfill to test the importer; gap backfill was reactivated afterward. Live capture and gap backfill are active; the importer scenario is inactive.
- Import identity strategy preserves every archive row with a unique `event_key`; `dedupe_key` is set only for the first timestamp/content-URI occurrence. 602 ambiguous collision/missing-URI rows retain a null dedupe key.

## Spotify capture
- Make scenario `7632594` (Live Spotify Capture) is active and polls hourly (changed from 15-minute polling to stay within Make Free's 1,000-credit monthly allowance).
- The trigger's start-position selection still emits a Make warning; do not assume its saved start cursor was retained.
- Make scenario `7635142` (Spotify Gap Backfill) is active and on demand. Spotify and Supabase connections report healthy.
- Backfill from `2026-12-27T23:13:14Z` fetched 12 records and inserted 0 because all 12 were already present. A second call fetched 0.
- Current `listening_events` count is 12, all `spotify_recently_played`, spanning `2026-12-28T13:18:23.795Z` to `2026-12-29T09:26:06.724Z`.
- Successful Make status alone is not proof of database insertion; a controlled live insert test remains outstanding.

## Remaining work
1. Complete Make's Dropbox authorization, use its native file-download module, then invoke the Supabase importer and reconcile all 263,511 archive rows.
2. Create secure owner authentication without exposing service-role credentials or opening private data to all signed-in users.
3. Verify live Spotify capture inserts rows and handles duplicate delivery.
4. Add durable sync cursor/run logging and monitoring within free-plan limits.
5. Build the private dashboard with stream counts and minutes (not hours), on the existing Supabase project.
6. Configure one free hosting target and verify deployment.
7. Add backup and restore procedures.

## Guardrails
- Never expose Supabase service-role credentials or other secrets.
- Do not weaken row-level security.
- Do not create a second database or enable Lovable Cloud Database.
- Preserve raw events and avoid destructive migrations or imports without verification.
- Prefer free service tiers and monitor their limits.
- Distinguish implemented, tested, and pending work accurately.
