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
- A prepared CSV exists and is below Supabase's 100 MB CSV import limit.
- The import batch is still `pending`: 263,511 rows expected, 0 imported. Historical import is not complete.

## Spotify capture
- Make scenario `7632594` (Live Spotify Capture) is active and polls every 900 seconds.
- Make scenario `7635142` (Spotify Gap Backfill) is active and runs on demand.
- Spotify and Supabase connections are currently reported healthy by Make.
- A successful Make run alone is not proof that new rows reached Supabase. Verify row counts and ingestion results after each test.

## Remaining work
1. Complete and verify the 263,511-row historical CSV import, including reconciliation against the source archive.
2. Verify that live Spotify capture inserts new rows and handles duplicates correctly.
3. Build reliable scheduled capture and sync monitoring without exceeding free-plan limits.
4. Build the private dashboard and analytics on the existing Supabase project.
5. Configure one free hosting target and verify deployment.
6. Add backup and restore procedures.

## Guardrails
- Do not expose Supabase service-role credentials or other secrets.
- Do not weaken row-level security.
- Do not create a second database or enable Lovable Cloud Database.
- Preserve raw events and avoid destructive migrations or imports without verification.
- Prefer free service tiers and monitor their limits.
