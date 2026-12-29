# Current verified status update (2026-12-29 evening)

This section supersedes older status statements below where they conflict. Older notes are retained as project history.

## Listening archive and playlist foundation
- Historical Extended Streaming History import is complete: 263,511 archive events, from 2022-04-25 through 2026-12-27.
- Latest observed total: 263,524 listening events, including 13 subsequent Spotify recent-played events. Re-check the live database before quoting a newer count.
- The latest stored recent-played event is 2026-12-29 18:06:26 UTC. Hourly Make polling is active, but uninterrupted live capture is not proven.
- Playlist registry contains 1,527 unique playlist IDs. There are 52 completed snapshots containing 5,237 items; most registered playlists do not yet have a baseline snapshot.

## stats.fm identity
- User-confirmed stats.fm username: `@demavid`; display name: `Davalente`.
- User confirms Plus and a lifetime Spotify history import.
- Public profile URL: `https://stats.fm/demavid`.
- The official production API documents `GET /api/v1/users/{userId}/profile` and user stream endpoints. The internal API userId has not yet been verified. Do not assume the username is the internal ID or claim private API access.

## Veyra MCP for Claude Web
- Deployed Supabase Edge Function `veyra-mcp`, version 1, in project `vtgulubfqowbbsafpigh`.
- MCP endpoint: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`.
- Health endpoint: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp/health`.
- Streamable HTTP JSON-RPC endpoint; currently exposes read-only tools `veyra_health` and `statsfm_resolve_public_profile`.
- Platform JWT verification is disabled for this function only because it validates a dedicated API key itself on every POST request.
- Added `public.veyra_mcp_api_keys`, with RLS enabled and all direct grants revoked from anon/authenticated/public. The table stores only the SHA-256 digest, never the plaintext key.
- A dedicated connector API key was generated and its digest stored. The plaintext key is not in GitHub or project docs; it must be provided to the owner for Claude's API-key connector setup.
- Source committed at `supabase/functions/veyra-mcp/index.ts`; setup and security instructions at `docs/CLAUDE_MCP_SETUP.md`.
- GitHub README corrected to reflect the actual completed archive import and current architecture.
- Deployment status is ACTIVE, but an external HTTP smoke test, authenticated MCP initialize/tools-list test, and Claude Web authorization are still pending. Do not report the connector as connected until those pass.
- If Claude's custom connector UI does not offer API-key authentication, do not disable authentication. Build an OAuth-compatible alternative.

## Remaining Veyra MCP / stats.fm tasks
1. Test the MCP health endpoint and authenticated JSON-RPC handshake from an external client.
2. Add the connector in Claude Web using the endpoint and one-time API key; user must complete the account-side authorization.
3. Run `veyra_health` from Claude and compare counts with Supabase.
4. Run `statsfm_resolve_public_profile` for `demavid`, verify the profile identity and resolve the internal stats.fm userId using a documented route.
5. Test accessible stats.fm stream endpoints and compare their coverage with Veyra's 263,511-row imported Spotify archive. Do not duplicate imported records.
6. Add additional read-only Veyra tools only after tests and review. Keep write tools separate and explicitly authorized.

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
