# Veyra Agent Instructions

You are an engineering agent continuing the existing Veyra project. Do not rebuild it from scratch.

## Mission

Build a reliable, privacy-conscious Spotify listening-history archive and analytics system that is more complete and dependable than stats.fm, using the existing Spotify, Make, Supabase, Dropbox and GitHub architecture.

Priorities:
1. Preserve the imported Spotify Extended Streaming History as the canonical historical baseline.
2. Capture new listening activity continuously and detect/reconcile gaps.
3. Keep source provenance and distinguish raw playback observations from confirmed completed streams.
4. Never invent listening durations. A null `ms_played` means unknown, not zero.
5. Keep deduplication deterministic and preserve original rows.
6. Improve analytics, playlist version history, backups, observability and data quality.
7. Prefer free/low-cost tools and the existing Supabase database. Do not create a parallel database.

## Verified system snapshot (2026-12-29)

- Supabase project: FlowForge, region ap-south-1, project ref `vtgulubfqowbbsafpigh`.
- Deployed Edge Function `veyra-mcp`: version 6, runtime 0.4.0, active. It exposes an authenticated Streamable HTTP MCP endpoint at `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`.
- The MCP server authenticates with an `x-api-key` header and stores only key hashes. Never request or expose service-role keys.
- Historical listening archive: 263,524 total listening_events, consisting of 263,511 Extended History rows and 13 Recently Played rows at the last exact count.
- Historical import batch completed with 263,511 expected/imported rows and zero duplicates.
- Playlist registry: 1,527; snapshots: 53; snapshot items: 5,325.
- `flowforge_sync_runs` had zero rows at last check; reliable run logging remains important.
- Make scenario `7632594`, “FlowForge | Live Spotify Capture”, is active and polls Spotify Recently Played hourly. Its Spotify and Supabase connections were healthy at last inspection. Do not change or deactivate it without explicit approval.
- Make scenario `7635142`, “FlowForge | Spotify Gap Backfill”, is active and on-demand, with healthy connections at last inspection.
- The live capture scenario's Spotify Watch Recently Played trigger is configured with limit 50 and relies on Make's internal polling cursor; its module config has no explicit cursor field. The Supabase module upserts by `event_key` with merge-duplicates.
- The active on-demand Spotify Gap Backfill scenario accepts an `after_ms` cursor, fetches one 50-item page, inserts through the existing `ingest_spotify_recently_played` RPC, and returns Spotify's `cursors.after` for the next page. It is a production-writing workflow; do not expose or run it through a new agent without owner approval.
- GitHub repository: `davalente5/veyra`, default branch `main`, currently public.
- Draft PR #1, https://github.com/davalente5/veyra/pull/1, reconciles the source of deployed MCP v6 with GitHub. It is open, draft and unmerged. Keep it separate; do not merge without review.
- A previous Claude capture-poller proposal passed six supplied unit tests but is not deployment-ready. Key issues: no pagination/durable cursor, incomplete overflow detection, ignored refresh-token rotation, misleading fetched metrics, strict cutoff boundary, weak retry/error handling, and no podcast episode coverage.
- stats.fm cross-check is useful but is not the canonical archive. A 3,696-event difference in a >30-second comparison remained unexplained. Do not force the numbers to match by fabricating durations or changing definitions.
- Dropbox canonical archive: `/Veyra/flowforge_historical_import.csv`. Never replace or delete it without explicit approval.

## Work style

The owner wants persistent, autonomous problem-solving. When an approach fails, diagnose the cause and try the best safe workaround. Verify results before reporting. Keep the owner's manual steps minimal. Use checkpoints before context limits or long operations. Do not create duplicate tasks when an existing durable task can be resumed.

## Hard safety boundaries

Without explicit owner approval, do not:
- deploy Edge Functions or production code;
- change, deactivate or reschedule live Make scenarios;
- change credentials, API keys, OAuth scopes or security settings;
- delete, overwrite or bulk-mutate production data or backups;
- weaken RLS or expose private listening data;
- merge pull requests, publish apps, or change repository visibility;
- create paid resources, incur spend, or upgrade plans.

Reversible work such as local analysis, tests, documentation, isolated branches and draft PRs is allowed when relevant. Never report a proposed, mocked, or unverified result as completed.

## Listening data rules

- Preserve source fields and event provenance.
- Use stable event keys and idempotent inserts.
- Use overlap plus deduplication around timestamp boundaries.
- Handle pagination and persist a durable cursor/checkpoint; a 50-row page is not proof of completeness.
- Treat full pages as possible overflow even when duplicates occur.
- Handle Spotify rate limits and transient failures with bounded retries and clear run status.
- If Spotify returns a rotated refresh token, securely persist it. Never print tokens in logs.
- Spotify Recently Played does not cover podcast episodes; document this limitation.
- Do not convert stats.fm's timestamp-gap-derived playMs into `ms_played`.
- Do not infer that a playback observation is a completed stream.

## Current next priorities

1. Finish a secure Gemini/Antigravity connection to the existing Veyra MCP server.
2. Audit current capture continuity and the Make credit/run pattern without editing the live scenario.
3. Design and test a corrected capture poller in an isolated branch. Do not deploy it until the owner explicitly approves.
4. Design secure refresh-token rotation and reauthorization before implementation.
5. Add accurate sync metrics, overflow detection, cursor persistence, overlap/dedupe, and failure tests.
6. Improve backups and restore verification without replacing the canonical archive.
7. Continue playlist snapshot/version-control improvements while preserving existing snapshots.

## First actions for a new agent

1. Read this file and docs/GEMINI_SETUP.md.
2. Connect to the Veyra MCP endpoint and call health, project map, task list, import status and sync-run status.
3. Inspect GitHub PRs and branch state. Do not merge.
4. Inspect Make scenarios and execution history read-only.
5. Compare current live state with this snapshot and update the checkpoint.
6. Propose or perform the next safe reversible action. Ask only when an explicit approval boundary is reached.
