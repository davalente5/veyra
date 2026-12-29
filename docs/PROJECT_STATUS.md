# Veyra project status

Last checked: 2026-12-29

## Purpose
Veyra is a private Spotify listening-history archive and analytics dashboard. The goal is to preserve raw listening events, import the user's Extended Streaming History, continuously capture newer plays, and provide reliable listening analytics.

## Existing infrastructure
- Supabase project: `FlowForge` (`vtgulubfqowbbsafpigh`, `ap-south-1`). Preserve this existing project and database.
- `public.listening_events` is the main event table. Row-level security is enabled; public, anonymous, and authenticated access remain restricted.
- Supporting tables: `flowforge_sync_runs`, `flowforge_sync_state`, and `flowforge_import_batches`.
- `pg_cron` and `pg_net` are installed.
- No Supabase Edge Functions are deployed yet.
- No Supabase Auth users exist yet. Do not add broad authenticated read policies or enable public signup just to make the dashboard work.

## Historical archive
- Extended Streaming History export: 263,511 records, dated 2022-04-25 through 2026-12-27.
- Prepared CSV: 66,768,339 bytes; SHA-256 `b2b5f3709d7dc0228e5fe2bc5c7554115e15e29b4864d49829e393077d0d5be0`.
- Three copies were attached to the 2026-12-29 conversation. All three mounted copies have the same SHA-256 and contain 263,511 rows with the expected 16-column schema. Use one canonical copy only.
- Import batch `4dade323-3fe0-432e-92c6-fa186b5bee0a` remains `pending`: 263,511 expected, 0 imported. Historical import is not complete.
- The Dropbox upload connector requires a ChatGPT-injected file parameter. The Code Mode invocation path cannot inject that parameter, and no supported Dropbox binary-upload or Supabase bulk-upload action is available in the connected tool set. Do not fabricate a file URL or pass a hand-built file parameter.
- Import identity strategy preserves every archive row with a unique `event_key`; `dedupe_key` is set only for the first timestamp/content-URI occurrence. 602 ambiguous collision/missing-URI rows retain a null dedupe key.

## Spotify capture
- Make scenario `7632594` (Live Spotify Capture) is active and polls hourly (changed from 15-minute polling on 2026-12-29 to stay within Make Free's 1,000-credit monthly allowance).
- The trigger's start-position selection still emits a Make warning; do not assume the saved start cursor was retained. Verify this in Make before any reactivation.
- Make scenario `7635142` (Spotify Gap Backfill) is active and on demand. Both Spotify and Supabase connections report healthy.
- Backfill from `2026-12-27T23:13:14Z` fetched 12 records and inserted 0 because all 12 were already present. A second call fetched 0. No additional gap records were recovered.
- Current `listening_events` count is 12, all `spotify_recently_played`, spanning `2026-12-28T13:18:23.795Z` to `2026-12-29T09:26:06.724Z`.
- A successful Make run alone is not proof of a database insert. The last inspected live run executed only the Spotify trigger; a controlled insert test remains outstanding.

## Remaining work
1. Transfer the prepared CSV into an ingestion path that can reach Supabase, then import and reconcile all 263,511 rows.
2. Create a secure owner authentication path without exposing service-role credentials or opening the private database to all signed-in users.
3. Verify live Spotify capture inserts rows and handles duplicate delivery correctly.
4. Add durable sync cursor/run logging and monitor failures within free-plan limits.
5. Build the private dashboard and analytics on the existing Supabase project.
6. Configure one free hosting target and verify deployment.
7. Add backup and restore procedures.

## Guardrails
- Do not expose Supabase service-role credentials or other secrets.
- Do not weaken row-level security.
- Do not create a second database or enable Lovable Cloud Database.
- Preserve raw events and avoid destructive migrations or imports without verification.
- Prefer free service tiers and monitor their limits.
- Distinguish implemented, tested, and pending work accurately.
