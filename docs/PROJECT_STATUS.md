# Live verification update (2026-12-30, 14:40 WAT)

This is the newest read-only verification snapshot. It supersedes older status statements below where they conflict. No production schema, data, Make scenario, credentials, or deployment was changed during this audit.

## Database and archive

- Supabase project `FlowForge` (`vtgulubfqowbbsafpigh`) is `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Exact live `listening_events` count: **263,551** = 263,511 `spotify_extended_history` + 40 `spotify_recently_played`.
- Extended-history date range: 2022-04-25 17:51:30 UTC through 2026-12-27 23:13:14 UTC.
- All 40 recent-played observations have `ms_played = NULL`. Their stored range is 2026-12-28 13:18:23.795 UTC through 2026-12-30 12:51:50.248 UTC (13:51:50 WAT). These are playback observations, not confirmed completed streams; durations remain unknown.
- The canonical Dropbox archive `/Veyra/flowforge_historical_import.csv` is present (66,768,339 bytes). Its import batch is `completed`: 263,511 expected/imported, zero duplicates. A second copy now exists at `/Veyra/Backups/flowforge_historical_import_2026-12-30.csv`; Dropbox reports both files as 66,768,339 bytes with identical content hash `557a408314e893b65ccdc94e9b6b4163c1f645f78ff1ce6593ed2b2c28334806`. The original remains untouched.
- Playlist registry: 1,527. Completed snapshots: 53, containing 5,325 items. Snapshot chunk records: 58.
- `flowforge_sync_runs` has **0 rows**. Successful Make runs therefore are not represented in the database's run log.
- `flowforge_sync_state` currently stores a checkpoint equal to the maximum `played_at` among the 40 recently-played rows. This is a point-in-time match, not proof of monotonicity: the deployed trigger still assigns `NEW.played_at` on every insert and can move the checkpoint backwards when an older event arrives late. Draft PR #12 addresses this; its migration is not applied.

## Make capture and MCP toolbox

- Team: `My Team` (3735073).
- Live scenario `FlowForge | Live Spotify Capture` (7632594) is active, configured for hourly polling, trigger limit 50, and healthy Spotify/Supabase connections. It has zero incomplete executions.
- The trigger is `spotify:watchRecentlyPlayedTracks`; its returned configuration contains no explicit saved cursor. Make's internal polling cursor and overflow handling remain unverified.
- The second module sends a separate Supabase POST for each play, upserting on `event_key`. The latest four successful scheduled executions consumed 9, 6, 3, and 11 credits respectively (at 04:57, 05:57, 06:57, and 12:57 UTC on 30 Dec). The latest 12:57 UTC run (13:57 WAT) added 10 new database observations and advanced the checkpoint to 12:51:50 UTC, verified by a before/after database count and checkpoint query. A fresh 14:38 WAT read still shows 263,551 total events (263,511 archive + 40 recent), all 40 recent observations with `ms_played = NULL`, and zero `flowforge_sync_runs` rows. The next hourly execution is scheduled for 13:57:23 UTC (14:57:23 WAT); it had not yet run at the 14:40 WAT check. It followed a six-hour gap from the previous 06:57 UTC (07:57 WAT) run. Earlier history also shows a seven-hour gap between the 21:57 UTC run on 29 Dec and the 04:57 UTC run on 30 Dec. This confirms the latest interval was recovered, but the available history still does not prove uninterrupted hourly capture.
- Spotify's official Recently Played endpoint allows at most 50 items per response, uses exclusive `after`/`before` cursors, and does not support podcast episodes: https://developer.spotify.com/personal/documentation/web-api/reference/get-recently-played
- The proposed bulk-capture PR #11 is **not safe to import** as written: it hard-codes a fixed `after` timestamp and relies on sorting to work around the non-monotonic trigger. The fixed cursor can strand older plays after the 50-item window is exceeded; sorting cannot protect against a late older insert. Keep it draft.
- The existing on-demand gap-backfill scenario (7635142) is production-write-capable. Do not expose it to agent toolboxes or run it without a separately approved backfill plan.
- A Make MCP toolbox now exists: `Veyra Read-Only` (toolbox 10592). It contains one active on-demand Spotify API wrapper (scenario 7652751), configured for GET only and annotated read-only. No toolbox API keys exist yet, and no external MCP-client connections are registered. Create a key in Make's UI (MCP Toolboxes → Veyra Read-Only → Keys → Add), store it securely, then connect the generated server URL to the chosen MCP client. Do not expose the hourly poller or gap backfill.

## Veyra MCP and source control

- Supabase Edge Functions: `veyra-mcp` ACTIVE v6, `veyra-import-extended-history` ACTIVE v4, and `veyra-claude-bridge` ACTIVE v1. There is **no deployed `veyra-capture` function**.
- The deployed `veyra-mcp` source is 35,243 characters and matches the source on PR #1's branch byte-for-byte. GitHub `main` contains a 21,501-character older version and does not match the deployment.
- GitHub `main` tracks `veyra-mcp` and `veyra-claude-bridge`, but the bridge source was stale (7,177 characters versus the deployed 7,590-character v1 source). PR #1 now syncs both `veyra-mcp` v6 and `veyra-claude-bridge` v1 byte-for-byte with Supabase and adds a bridge security README. The legacy importer remains absent from `main` and PR #1; draft PR #20 tracks its deployed v4 source and remediation plan.
- PR #1 (source reconciliation) is open, draft, unmerged. PR #2 (Antigravity handoff) is also open, draft, unmerged. Antigravity's authenticated MCP handshake and `veyra_health` call were reported as successful using `Authorization: Bearer <key>`; never put the plaintext key in GitHub or logs.
- Make toolbox and Veyra MCP are separate integrations: the former exposes one GET-only Spotify API wrapper; the latter exposes Veyra's read-only archive/analytics tools and bounded task-queue tools.

## Security and diagnostics

- All 13 inspected public tables have RLS enabled and zero policies. Supabase reports 13 INFO-level `rls_enabled_no_policy` notices. A read-only privilege check found no direct grants to `anon`, `authenticated`, or `PUBLIC`; health and performance advisors returned no findings. This is a deliberately restrictive service-role-only design. Do not add broad policies, grants, or disable RLS to silence the informational notices.
- Do not expose the service-role key, weaken RLS, or return raw `raw_event` payloads to browser clients.

## Legacy importer warning

- The active `veyra-import-extended-history` v4 function has gateway JWT verification enabled, but its source does not perform an owner/allowlist check before using the service-role key. The last inspected Auth configuration reported email sign-ups open with email confirmation required; if that setting is unchanged, any confirmed project user may be able to invoke this privileged import endpoint.
- Its deployed source is not present on `main` or PR #1's branch. Draft PR #20 now tracks the exact deployed v4 source and a remediation plan on a branch stacked on PR #1; it is not merged. PRs #13, #14, and #19 were superseded and closed. No secrets are committed.
- The function checks the upload size and parsed row count, but it does **not** calculate or compare a SHA-256 digest. Its `EXPECTED_SHA256` constant differs from the canonical import batch checksum currently stored in the database. It writes that constant into `file_checksum` if called.
- It commits batches of up to 500 rows as it streams; a later validation failure does not roll back earlier batches. The canonical import is already complete, so do not call this legacy endpoint again. Before any future use, add owner-only authorization, real streaming hash verification, transactional/resumable safety, and a one-time completed-batch guard, or retire the endpoint after an approved review.
- Follow-up Make caller audit found two inactive, on-demand import scenarios, both with zero incomplete executions: `Veyra | Historical Spotify Archive Import` (7637737) and `Veyra | Import Historical Spotify Archive` (7638062). Each has one recorded failed run. Scenario 7637737's HTTP request returned 500 with a recorded Dropbox download 403. Its stored execution payload contains a private importer-token input; do not repeat it in source control or chat. Treat it as exposed in retained execution data and rotate it if still valid, only with owner approval. Scenario 7638062 successfully fetched the 66,768,339-byte CSV from Dropbox, then its HTTP request failed with Service Unavailable; its stored module config sent the project's public anon JWT in both `Authorization` and `apikey`, and Supabase function-v4 runtime logs around the same attempt show three `ReadableStream.pipeTo` errors. This is strong evidence that the v4 runtime was reached using a public project key; `verify_jwt` is not owner authorization. The specific code defect is a Web `ReadableStream.pipeTo()` call with `csv-parse`'s Node.js Transform `parser.writable`; the package documents `parse()` as a Node stream, so this API mismatch explains the failure. Both scenarios remain inactive; do not replay or delete them until dependencies are reviewed. Neither recorded run was successful. The canonical archive was separately completed through the chunked import workflow.

## Capture reliability pull requests

- PR #8 (durable lease/fencing), PR #9 (timestamp-tie pagination), and PR #10 (gap/late-play handling) are stacked draft PRs. Their latest observed GitHub Actions capture-test runs passed, but none is deployed. PR #8's PostgreSQL lease rehearsal passed on its current head.
- PR #18 is a draft stacked on PR #10's latest head. It adds a 90-second Spotify polling budget and 140-second overall network deadline (within Supabase Free's documented 150-second Edge Function wall-clock allowance), bounded retry waits, and partial-progress/gap persistence when the polling budget expires. The latest PR #18 head is `19f5a55fdd5e2b4b6672098910eecd69fc28c47b`. GitHub Actions run `52761699548` passed both jobs: 62/62 Node tests and a real-handler PostgREST 12.2.8 rehearsal against disposable PostgreSQL 17 with the actual lease migration. A stale archive-cutoff test fixture was corrected to include its track URI; runtime code was unchanged by that test-only fix. The integration rehearsal verified insertion, idempotent replay, refresh-token rotation persistence, stale-run recovery, gap recording, and final invariants (71 rows, no invented durations, no open runs). PR #18 remains draft and has no submitted independent reviews. PR #18 remains draft and requires independent review; no production deployment or migration was made. Superseded execution-budget drafts #16 and #17 are closed, unmerged.
- PR #12 (monotonic sync checkpoint) is an independent draft PR. Its PostgreSQL 17 regression workflow run #4 passed on the exact current head, including assertions for function owner, SECURITY DEFINER mode, hardened search_path, service_role-only execute ACL, and table RLS/grant preservation. A read-only production review confirmed the existing trigger is attached to `listening_events`, owned by `postgres`, SECURITY DEFINER with `search_path=public, pg_temp`; only `service_role` can execute it, and `flowforge_sync_state` has RLS enabled with DML grants only to `service_role`. The proposed migration has not been applied. It is technically aligned with the live object and test suite, but still requires explicit owner approval before production application.
- PR #11 (bulk Make capture) remains draft and should not be imported until its fixed-cursor and checkpoint design is replaced.
- PR #8–#10 must be reviewed as a dependency stack, not merged as unrelated changes. The Spotify poller cannot recover events Spotify no longer returns; any recorded gap needs a separate, explicit reconciliation source/plan.

## Dashboard and connected build platforms

- Floot project `Veyra` (`b3736c9d-de92-43f2-ae07-0e9ed4415cbb`) exists. Its daily 100-action build limit was reached; the reported reset is 2026-12-30 16:00 UTC (17:00 WAT). File/resource inspection is blocked until then. Do not upgrade or spend money just to bypass this.
- Lovable project `Veyra` (`e9eebbcf-5fbd-42af-8085-2a5fb761be8f`) is unpublished and `needs_attention: out_of_credits`. Inspection of its current commit found the root route is still the generated blank-page placeholder; the plan describes a secure read-only dashboard, but that dashboard is not yet implemented in this Lovable project. Its browser Supabase client uses only the publishable key; no service-role key was found in the inspected source files. Treat Lovable as a scaffold, not a working production dashboard.
- No Veyra project was found in the connected Vercel account or Replit apps.
- Dropbox `/Veyra` contains the canonical CSV and a `Backups` folder. The backup copy in `/Veyra/Backups` has been verified against the source using identical Dropbox content hashes. The previously referenced handoff Markdown file was not found in that folder.

## Next priorities

1. Independently review PR #12 and the deployed trigger, then request explicit approval before applying its migration.
2. Review PR #8–#10 together, including their PostgreSQL migration rehearsal, timestamp ties, gap bookkeeping, late-event reconciliation, refresh-token rotation, and the new PR #18 execution budget. Run CI and the separate PostgREST rehearsal before any production cutover.
3. Replace per-play Make operations with a tested, bounded bulk/capture design that uses a durable cursor, overlap and idempotency, gap records, and a monotonic checkpoint. Do not import PR #11 as written.
4. Add real run-level observability and alerting; the current `flowforge_sync_runs` table is empty.
5. Reconcile stats.fm definitions and coverage against Veyra without copying inferred durations or duplicating archive events.
6. Establish an independent backup and perform a restore rehearsal without overwriting the canonical Dropbox archive.
7. Resume Floot inspection after its daily reset and finish one private, owner-authenticated dashboard on the existing Supabase project. Keep Lovable unpublished unless it is deliberately selected as the sole dashboard platform.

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
