# Live verification update (2026-12-30, Nigeria time)

This is the newest independently verified snapshot and supersedes older count/status statements below where they conflict.

## Database and archive
- Supabase project `FlowForge` (`vtgulubfqowbbsafpigh`) is `ACTIVE_HEALTHY`, PostgreSQL 17.
- Exact live `listening_events` count: **263,525** = 263,511 `spotify_extended_history` + 14 `spotify_recently_played`.
- Extended-history date range: 2022-04-25 17:51:30 UTC through 2026-12-27 23:13:14 UTC.
- Recently-played observations: 14, all have `ms_played = NULL`; newest observation is 2026-12-29 21:20:51.887 UTC. Never infer durations from timestamp gaps.
- Playlist registry: 1,527; snapshots: 53; snapshot items: 5,325.
- One historical import batch is completed. `flowforge_sync_runs` remains empty (0 rows).
- `flowforge_sync_state` records two captured recent-played events and most recently advanced at 2026-12-29 21:57:26 UTC. This is not equivalent to complete run-level monitoring.

## Make capture verification
- Team: `My Team` (team ID 3735073).
- `FlowForge | Live Spotify Capture` (7632594) is active, scheduled hourly, with healthy Spotify and Supabase connections and zero incomplete executions.
- Its trigger is `spotify:watchRecentlyPlayedTracks`, configured with limit 50. The trigger configuration does not expose a saved cursor in the returned module config; Make's internal polling cursor behaviour and overflow handling remain unverified.
- The capture writes each event using a PostgREST upsert on `event_key`; do not assume a successful scheduled run proves a new event was inserted.
- `FlowForge | Spotify Gap Backfill` (7635142) is active and on-demand. It fetches one page of up to 50 recently played records after a caller-supplied cursor and writes them through `ingest_spotify_recently_played`. It is production-write-capable and must not be exposed to agent toolboxes without explicit approval.
- No Make MCP Toolbox exists yet. Keep the hourly poller out of any toolbox.

## Supabase security check
- All 13 inspected public tables have RLS enabled.
- The 13 tables currently have zero RLS policies; Supabase classifies this as an INFO-level `rls_enabled_no_policy` notice.
- A read-only check found no direct table grants to `anon`, `authenticated`, or `PUBLIC` on those public tables. This is consistent with a deliberately closed, service-role-only access design. Do not add broad policies, grants, or disable RLS to silence the informational notice.
- Any future dashboard/agent access must be designed and tested against the actual server-side access path and least-privilege requirements.

## Antigravity and integration handoff
- Antigravity completed a real Veyra MCP handshake using `Authorization: Bearer <key>`; its test found `x-api-key` returned HTTP 401 while Bearer authentication returned HTTP 200.
- It listed 17 Veyra tools and successfully called `veyra_health`. No production changes were made by that verification.
- `docs/GEMINI_SETUP.md` was corrected on the Antigravity documentation branch to use Bearer authentication.
- Spotify is connected to Make through a healthy existing OAuth connection. Antigravity does not inherit ChatGPT's Spotify connection. Recommended next integration is a restricted Make MCP Toolbox with narrow on-demand wrappers; do not expose the poller or gap backfill.
- stats.fm identity remains the public profile `demavid` (`https://stats.fm/demavid`). Public API profile/stream checks should be read-only; no stats.fm private token or Spotify credential is needed for public profile data.

# Current verified status update (2026-12-29 late evening)

This section supersedes older status statements below where they conflict. Older notes are retained as project history.

## Listening archive and playlist foundation
- Exact live database counts: 263,524 listening events, comprising 263,511 Spotify Extended Streaming History rows and 13 Spotify Recently Played observations.
- The imported history spans 2022-04-25 through 2026-12-27. The newest stored recent-played observation is 2026-12-29 18:06:26.801 UTC.
- All 13 null `ms_played` values belong to recent-played observations. These are unknown durations and must not be filled using timestamp gaps.
- Playlist registry contains 1,527 unique playlist IDs; 53 snapshots contain 5,325 snapshot items.
- `flowforge_sync_runs` currently has zero rows. Hourly capture has succeeded in observed runs, but continuous gap-free capture and complete run logging are not yet proven.

## stats.fm comparison
- User-confirmed stats.fm username: `@demavid`; display name: `Davalente`; public profile: `https://stats.fm/demavid`.
- Claude's 2026-12-29 worker report says the internal stats.fm user ID was resolved and the public `/streams` route returned history from 2022-04-25. It reported 13 streams after the export boundary, matching Veyra's 13 recent-played observations. This is a useful cross-check, not proof of uninterrupted capture.
- The reported stats.fm recent `playMs` values appear to follow timestamp gaps and must not be treated as verified Spotify playback durations or copied into Veyra's `ms_played`.
- Reported lifetime totals differ: stats.fm 210,574 streams versus 214,270 Veyra imported events over 30 seconds. The difference remains unexplained; investigate filtering and counting definitions before treating either as incorrect.

## Veyra MCP
- Live Supabase Edge Function `veyra-mcp` is ACTIVE at deployed function version 6; its source reports runtime version 0.4.0.
- Endpoint: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`; health endpoint: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp/health`.
- The live runtime includes read-only archive/analytics/playlist tools and bounded durable task-queue tools. It authenticates POST requests using a dedicated API key whose SHA-256 digest is stored in Supabase; the plaintext key must never be committed or logged.
- GitHub's previous `main` source was version 0.2.0 and lagged the deployed version 0.4.0. A review branch is being prepared to reconcile the source with the live deployment. Do not deploy from an unreviewed branch.

## Spotify capture and Make usage
- Make scenario `7632594` is active, polls Spotify Recently Played hourly, and has a 50-track trigger limit. Its current flow sends each returned track through a separate Supabase request with duplicate protection.
- Make team usage was 363 operations consumed against the 1,000-operation Free allowance at the time of the 2026-12-29 check. Do not reduce polling to three-hour intervals without proving the 50-item window cannot overflow; that would increase the maximum unseen-play window.
- The scenario's current trigger configuration did not expose a saved `data` cursor in the module configuration read. The internal polling cursor remains unverified.
- No live capture scenario changes have been made. Any batching or polling adjustment requires a tested design, a backfill/reconciliation plan, and owner approval.
- Scenario `7635142` (Spotify Gap Backfill) remains active and on demand. Its recent successful empty run does not prove that all historical gaps have been reconciled.

## Remaining reliability work
1. Verify the Make trigger cursor and the precise behaviour when more than 50 plays occur between polls.
2. Design safe batching that preserves idempotent upserts and does not create a larger gap window.
3. Add durable sync-run logging and cursor/gap monitoring; the current sync-run table is empty.
4. Reconcile stats.fm and Veyra counting definitions, especially the 3,696-event difference between the reported over-30-second totals.
5. Establish and test independent backups before relying on the archive as durable storage.
6. Keep the Floot dashboard unpublished until source configuration, authentication, and Supabase connection details are verified.

# Veyra project status

Last checked: 2026-12-29

## Purpose
Veyra is a private Spotify listening-history archive and analytics dashboard. Preserve every available listening event, import Extended Streaming History, continuously capture newer plays, and provide richer analytics than stats.fm. All duration displays must use minutes, not hours.

## Existing infrastructure
- Supabase project: `FlowForge` (`vtgulubfqowbbsafpigh`, `ap-south-1`). Preserve this existing project and database.
- `public.listening_events` is the event table. RLS is enabled; public, anonymous, and authenticated access remain restricted.
- Supporting tables: `flowforge_sync_runs`, `flowforge_sync_state`, and `flowforge_import_batches`.
- `pg_cron` and `pg_net` are installed.
- Supabase Edge Function `veyra-import-extended-history` is active, JWT verification enabled, version 4. It accepts a multipart CSV and performs collision-safe, idempotent `event_key` upserts in batches of 500, then reconciles the expected row count.
- Make Dropbox connection `13075287` is now verified healthy. Native Dropbox `getFile` successfully downloaded `/Veyra/flowforge_historical_import.csv` (66,768,339 bytes).
- Make scenario `7638062` is the native Dropbox-to-importer test. It is currently inactive after the test returned HTTP 503 when sending the 66.8 MB multipart payload to the Supabase Edge Function.
- No Supabase Auth users exist yet. Do not add broad authenticated read policies or enable public signup just to make the dashboard work.

## Historical archive
- Extended Streaming History export: 263,511 records, dated 2022-04-25 through 2026-12-27.
- Canonical Dropbox file verified at `/Veyra/flowforge_historical_import.csv` (66,768,339 bytes). Dropbox content hash matches the prepared local CSV; SHA-256 `b2b5f3709d7dc0228e5fe2bc5c7554115e15e29b4864d49829e393077d0d5be0`.
- CSV has 263,511 data rows and the expected 16-column schema. `raw_event` uses the database default `{}`.
- Import batch `4dade323-3fe0-432e-92c6-fa186b5bee0a` is `pending`: 263,511 expected, 0 imported. The 503 occurred before any archive rows were inserted; database count remains 12 total, 0 archive rows.
- Direct 66.8 MB request to the Supabase Edge Function is not viable. Next ingestion design must use chunked transfer or a trusted server-side Dropbox API fetch; do not retry the same full-size multipart request.
- Import identity strategy preserves each archive row with unique `event_key`; `dedupe_key` is set only for the first timestamp/content-URI occurrence. 602 ambiguous collision/missing-URI rows retain null `dedupe_key` to avoid collapsing distinct plays.

## Spotify capture
- Make scenario `7632594` (Live Spotify Capture) is active and polls hourly to stay within Make Free's 1,000-credit monthly allowance.
- Its trigger's start-position selection previously emitted a warning; verify its saved cursor before assuming continuous gap-free capture.
- Make scenario `7635142` (Spotify Gap Backfill) is active and on demand. Spotify and Supabase connections report healthy.
- Backfill from `2026-12-27T23:13:14Z` fetched 12 records and inserted 0 because all 12 were already present; a second call fetched 0.
- Latest database check: 12 total events, all `spotify_recently_played`; no historical archive rows yet.
- Successful Make status alone is not proof of a database insert. A controlled live insert test remains outstanding.

## Remaining work
1. Implement chunked archive transfer/import and reconcile all 263,511 rows.
2. Create secure owner authentication without exposing service-role credentials or opening private data to all signed-in users.
3. Verify live Spotify capture inserts rows and handles duplicate delivery.
4. Add durable sync cursor/run logging and monitoring within free-plan limits.
5. Build the private dashboard on the existing Supabase project. Show stream counts and minutes, never hours; include trends, rankings, listening sessions, repeat behaviour, skips where available, and discovery analytics.
6. Configure one free hosting target and verify deployment.
7. Add backup and restore procedures.

## Guardrails
- Never expose Supabase service-role credentials or other secrets.
- Do not weaken RLS.
- Do not create a second database or enable Lovable Cloud Database.
- Preserve raw events and avoid destructive migrations or imports without verification.
- Prefer free service tiers and monitor their limits.
- Distinguish implemented, tested, and pending work accurately.


## Veyra app build (2026-12-29)
- Created the Veyra app in Floot Free: project `b3736c9d-de92-43f2-ae07-0e9ed4415cbb`.
- Built the initial dark, responsive dashboard shell with live-data states, minute-based metrics, artist/track rankings, and archive diagnostics. All sample/demo figures were removed from the live dashboard view.
- Added protected backend endpoint `GET /_api/veyra-overview` using Floot's `requireViewer()`; it reads the existing Supabase tables and analytics views server-side.
- Added server-only Supabase REST helper. Supabase URL and service-role key are requested through Floot's secure credential flow; they are not embedded in browser code or committed to GitHub.
- Added database migration `add_resumable_veyra_archive_chunks`: creates `flowforge_import_chunks` and service-role-only RPC `ingest_veyra_archive_chunk`. Each chunk is 1–1,000 rows, transactionally inserts with `ON CONFLICT DO NOTHING`, checkpoints by batch/chunk index, and updates import progress. Replaying a completed chunk returns its prior result without inserting again.
- Verified the new chunk table exists, the RPC exists, RLS is enabled, anon/authenticated cannot read the table or execute the RPC, and service_role can execute the RPC.
- Added protected `POST /_api/veyra-import-chunk` endpoint and browser-side streaming CSV importer. It verifies the exact 66,768,339-byte archive and SHA-256 before sending, then parses and uploads 500-row chunks with durable database checkpoints. Retrying the same file replays already-accepted chunks without duplicating events.
- Added `papaparse` and its type definitions; latest Floot typecheck is clean. Preview was checked at a 370px mobile viewport; the app renders and reports the missing server credential clearly.
- Floot project typecheck is clean. Dashboard data connection and end-to-end import remain pending until the secure Supabase credential is connected and a real data request is verified.
- Vercel deployment is not yet configured; do not publish the preview as production or claim the dashboard is live until access control and real-data tests pass.


## Historical archive import completed (2026-12-29)
- Downloaded the exact Dropbox source `/Veyra/flowforge_historical_import.csv` and verified 66,768,339 bytes and SHA-256 `b2b5f3709d7dc0228e5fe2bc5c7554115e15e29b4864d49829e393077d0d5be0` before ingestion.
- Imported all 263,511 archive records into the existing Supabase `listening_events` table using 107 resumable, idempotent chunks. Every chunk has a durable checkpoint and content hash.
- Final batch status: `completed`; imported_count 263,511; duplicate_count 0. Chunk accounting: 263,511 rows processed, 263,511 inserted, chunk indexes 0–106.
- Database verification: 263,511 distinct archive event keys, 0 missing timestamps, 0 unknown archive durations, 1 missing track URI, 602 null dedupe keys retained to preserve ambiguous records; no archive records discarded.
- Combined database total is 263,523 events, including 12 separately captured Spotify Recently Played events.
- Archive date range: 2022-04-25 17:51:30 UTC through 2026-12-27 23:13:14 UTC.
- Added the album analytics view and expanded the dashboard overview API to return daily coverage across the full archive plus top-20 artist, album and track summaries.
- Verified the Veyra overview endpoint returns HTTP 200 with live Supabase data; latest typecheck clean; current automated test suite: 1 passed, 0 failed (2 hook specs excluded by default).
- The Make live-capture scenario remains active hourly with healthy Spotify and Supabase connections. A manual run completed successfully but received no new Spotify bundles (one operation); this does not yet prove a fresh play has traversed the entire pipeline. The on-demand gap backfill also succeeded with 0 plays fetched after the latest stored recent-played cursor.
- App remains unpublished. The first publish is configured to be internal behind Floot sign-in; do not switch to public publishing or expose Supabase credentials.

- Added a database trigger for new `spotify_recently_played` inserts to maintain `flowforge_sync_state` with the last event key, last played/ingested timestamps, and cumulative captured-event count. The trigger is installed; its live write will be confirmed when Spotify supplies a new play.


## Playlist archive and version control foundation (2026-12-29)
- Spotify's authenticated `GET /v1/me/playlists` returned 1,529 playlist entries. Veyra ingested the full paginated library into `veyra_playlist_registry`; 1,527 unique playlist IDs are stored after deduplication.
- Created service-role-only, RLS-protected `veyra_playlist_snapshots`, `veyra_playlist_snapshot_items`, and `veyra_playlist_snapshot_chunks` tables.
- Captured 50 complete baseline snapshots covering 5,033 playlist items. All snapshots are marked completed; none are left partial.
- The `pm/` playlist (3,021 items) was captured in 51 pages of 60 items, with the final 21-item page, then finalized only after count and contiguous-position checks passed.
- Implemented idempotent snapshot start, chunk append, finalize, and compare RPCs. Duplicate chunks are replay-safe; changed content under the same chunk index is rejected. Comparison tracks additions, removals and position changes, including repeated track occurrences.
- Tested the Make workflows for starting a snapshot, saving a 60-item Spotify API page, saving the final partial page, and finalizing; verified the returned snapshot was completed with 101 items. Test records were removed afterward.
- Snapshot coverage is a baseline for the first 50 playlists returned by the initial playlist listing, not all 1,527 registered playlists. The registry contains 1,527 unique playlists; future snapshots should be captured before edits or on a chosen schedule. No playlist contents were edited by this work.
- Added chunked snapshot workflows for large playlists up to 100,000 items, with 60-item Spotify API pages. The full playlist library is registered, but only 50 playlists currently have stored item snapshots.

- Added the full on-demand Make workflow `Veyra | Snapshot Playlist Before Edit`. It fetches metadata, pages through playlist items in 60-item chunks, appends them idempotently, and finalizes only after exact count/position validation. Tested against a new one-item playlist end to end; replay against an existing 101-item snapshot also succeeded.
- The Spotify playlist registry has 1,527 unique playlist IDs from 1,529 API entries. The current snapshot archive has 52 completed snapshots containing 5,237 items; 1,476 registered playlists still have no baseline snapshot. This is expected: future versions should be captured before edits rather than bulk-snapshotting every playlist.
- The large `pm/` snapshot was completed using 51 direct Spotify pages and the database chunk RPC after the one-request Make aggregator exceeded the service's request-size/processing limits. No partial snapshot was left behind.
- Make scenario activation was restored after tests: the hourly live-capture scenario and on-demand gap-backfill scenario are active. Playlist helper scenarios are on-demand and inactive until needed.
- Vercel Hobby is connected, but no GitHub project is linked. The GitHub repository remains documentation/schema-status focused; Floot Free currently does not provide the full code-export/Git sync needed to mirror this app to GitHub. No Vercel deployment has been claimed or created.

- Captured the user's Release Radar playlist as a complete baseline: 203 items. It is now part of the 52 completed snapshots.
- The reusable before-edit workflow was tested both with an existing completed snapshot (safe replay) and a previously unsnapshotted one-item playlist (new snapshot completed).
- Credential check: Floot reports the server credential is connected, but the `SUPABASE_URL` value has a `lovable.dev` URL shape instead of the existing Supabase project URL. The service-role key's shape is plausible, but no real connection test should be trusted until the URL is corrected. A URL-only correction request was blocked by Floot's Free daily action cap.
- Floot Free daily limit resets at 2026-12-30 16:00 UTC (17:00 Nigeria time). The app is still unpublished; first publish is configured as internal behind Floot sign-in.
- GitHub repo `davalente5/veyra` is accessible with admin/push permissions and now contains the project-status and playlist-versioning documentation. It does not yet contain the Floot app source. Vercel Hobby is available but has no linked Veyra project; deployment remains pending a source-code path.
