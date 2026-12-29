# Veyra Claude Bridge

**Status:** Remote MCP server deployed as version 5 with 17 tools: 10 bounded read-only data tools, a system map, and six durable task-queue/checkpoint tools. The queue is live; autonomous Claude execution still requires the owner to connect a fresh key and configure a Claude Cowork scheduled task or separately authorized Anthropic API worker. The previously generated connector key was revoked because it had appeared in chat history; no active Claude connector key currently exists. The owner must create a fresh high-entropy key privately and store only its SHA-256 hash before connecting Claude.

## MCP endpoint

`https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`

Health endpoint: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp/health`

Server name: `veyra-mcp`  
Supabase project: `vtgulubfqowbbsafpigh`

## Connect Claude Web

1. Open Claude Web → **Settings → Connectors → Add custom connector**.
2. Name it **Veyra**.
3. Enter the MCP endpoint above.
4. Choose **API key** authentication.
5. Choose **Authorization: Bearer**.
6. Paste the newly generated private connector key.
7. Add/connect the connector, then test `veyra_health`, `listening_history_summary`, and `statsfm_resolve_public_profile`.

The server is deployed with Supabase gateway JWT verification disabled because it implements its own bearer-token authentication. Every MCP POST request must provide a token of at least 40 characters. The server hashes the supplied token with SHA-256 and checks it against `public.veyra_mcp_api_keys`. Only the hash is stored. The table has RLS enabled and is accessed by the server using its server-side Supabase service credential. Never expose that service credential.

To create a new connector key, generate a high-entropy token locally (for example with a password manager or a local cryptographic random generator). Keep the raw token out of ChatGPT, GitHub, and project documentation. Insert only its SHA-256 hash into `public.veyra_mcp_api_keys`; `pgcrypto` is installed in the `extensions` schema. Example SQL, replacing the placeholder locally:

```sql
insert into public.veyra_mcp_api_keys (key_hash, label)
values (encode(extensions.digest(convert_to('PASTE_PRIVATE_TOKEN_HERE', 'UTF8'), 'sha256'), 'hex'), 'Claude Web MCP v5');
```

Then paste the raw token directly into Claude's connector settings using Authorization: Bearer. Verify the connector works, and revoke any previous key rows. Never paste the token into this chat.

## Tools currently exposed

The bridge exposes 17 tools:

**Read-only project and data tools**
- `veyra_health`: live database health and listening/playlist counts.
- `listening_history_summary`: archive counts and recent daily aggregates.
- `search_listening_history`: bounded search by date, track, artist, album, or source.
- `get_analytics`: fixed allowlisted analytics views.
- `get_playlist_registry`: paged playlist registry.
- `get_playlist_snapshots`: saved playlist versions and hashes.
- `get_playlist_snapshot_items`: paged exact-order snapshot contents.
- `get_import_status`: import batches and checksums.
- `get_sync_runs`: recent sync/backfill outcomes.
- `statsfm_resolve_public_profile`: read-only public stats.fm identity probe.
- `veyra_project_map`: system inventory covering the repository, Supabase tables/views and health, known Make scenarios, Dropbox archive location, Floot project reference, tool inventory, and safety boundaries.

**Durable autonomous-work tools**
- `veyra_task_create`: add a work item with criteria, priority and autonomy mode.
- `veyra_task_list`: inspect queued/running/blocked/completed work and checkpoints.
- `veyra_task_claim_next`: atomically claim one eligible task using a lease.
- `veyra_task_checkpoint`: persist progress and renew the lease.
- `veyra_task_transition`: block, request approval, pause, complete or fail a task.
- `veyra_task_events`: inspect the append-only task audit trail.

The queue tables are protected by RLS. Public and authenticated roles have no table access; the bridge uses its server-side service credential. The claim function is atomic and uses row locking to prevent two workers claiming the same task. Task context rejects credential-like values. Consequential actions such as deployment, data deletion, credential management and external spending require `approval_required`; this metadata does not itself grant permission.

The bridge does not expose arbitrary SQL, service credentials, Spotify playback controls, unrestricted playlist edits, or unrestricted access to GitHub/Make/Dropbox/Floot. Connect the corresponding native Claude connectors separately where available for full source and automation inspection. The project map is an index, not a substitute for those connectors.

## Known stats.fm identity

- Confirmed username: `@demavid`
- Display name shown in user's screenshot: `Davalente`
- User reports stats.fm Plus and lifetime Spotify history import.
- Invite URL supplied: `https://stats.fm/invite/demavid`
- Public profile candidate: `https://stats.fm/demavid`
- The screenshot confirms the username but does not establish the internal API user ID or private-stream API access. The MCP now tests `/api/v1/users/{username}` as a candidate, but the documented route parameter is `userId`; username acceptance is not yet verified. The resolver marks an ID as resolved only when the returned custom ID matches `demavid`. Respect stats.fm privacy settings, authentication and terms. Never treat a public profile response as proof of access to private history.

## Project continuity brief for Claude

Veyra is a private Spotify listening-history archive and analytics project. The user's goal is a more comprehensive and reliable history system than stats.fm, using Spotify, Make, Supabase, Dropbox, and the Veyra application.

### Existing assets and verified state

- Supabase project ref: `vtgulubfqowbbsafpigh`
- Supabase URL: `https://vtgulubfqowbbsafpigh.supabase.co`
- Supabase project is active and healthy.
- Historical Spotify extended-history import completed: 263,511 events, date range 2022-04-25 through 2026-12-27.
- Latest verified total: 263,524 listening events, comprising 263,511 extended-history archive rows and 13 Spotify recent-played rows.
- Existing tables include `listening_events`, `flowforge_sync_runs`, `flowforge_sync_state`, `flowforge_import_chunks`, `veyra_playlist_registry`, `veyra_playlist_snapshots`, `veyra_playlist_snapshot_items`, and `veyra_playlist_snapshot_chunks`.
- RLS is enabled on listening and playlist archive data. Access is restricted to service role. Never weaken RLS.
- Latest verified playlist counts: 1,527 registered playlists, 52 snapshots, and 5,237 snapshot items. The current Queue Time Capsule has 88 items and two preserved versions; its latest snapshot matches the current Spotify playlist.
- Make live-capture scenario `7632594` remains active hourly. It polls recently played tracks, not true continuous playback. The latest manual run succeeded but added no new row; newest stored event remained 2026-12-29 18:06:26.801 UTC.
- Make gap-backfill scenario `7635142` is active on-demand. The latest backfill returned zero new plays, indicating no new Spotify recent-played items after the saved cursor at that check.
- Make Free plan allowance is limited; avoid wasteful polling or excessive operations.
- Recent-played records may not include `ms_played`. Never invent play duration.
- Veyra Floot project ID: `b3736c9d-de92-43f2-ae07-0e9ed4415cbb`.
- GitHub repository: `davalente5/veyra`.
- Dropbox archive: `/Veyra/flowforge_historical_import.csv`.
- Floot Supabase URL configuration was previously found incorrect and needed correction. Verify current configuration before assuming fixed.
- The owner must manually add and authorize this connector in Claude.

### Core engineering requirements

1. Preserve the historical archive and make all imports resumable, idempotent, deduplicated, and verifiable.
2. Build a separate playback-observation/session model for current playback state, track changes, partial plays, skips, pauses, seeks, and completed plays. Do not label an observation as a completed stream without evidence.
3. Preserve all available metadata: track/artist/album identifiers and names, album art, ISRC, duration, progress, device, context, shuffle/repeat, timestamps, and playback state when the source provides them.
4. Reconcile Spotify recently-played records with observations without double-counting.
5. Improve stats.fm integration read-only first. Resolve the internal user ID from the confirmed username, test supported endpoints, understand privacy/auth restrictions, compare totals and records, and document gaps. Do not scrape private endpoints or bypass access controls.
6. Make dashboard counts and charts agree with database queries; handle PostgREST pagination limits.
7. Preserve playlist version snapshots before user-requested edits. Compare additions, removals, ordering, duplicates and listening flow. Restore only snapshots actually captured.
8. Build backend jobs that continue independently of ChatGPT/Claude usage limits where feasible, within Spotify API rules and Make/Supabase quotas.
9. Keep all secrets server-side. Never expose service-role keys, OAuth refresh tokens, or connector tokens in frontend code, GitHub, logs, or chat.
10. Do not publish Veyra publicly, weaken RLS, modify Spotify playlists, or perform destructive operations without the user's explicit authorization.

### Immediate Claude tasks after connecting

1. Call `veyra_health` and compare live database counts with the historical checkpoints above.
2. Call `statsfm_resolve_public_profile` with `demavid`. Record the exact HTTP status, final profile URL, title, metadata, and any candidate IDs. Verify identity before saving an ID.
3. Determine the correct internal stats.fm user ID and verify which read-only profile/recent-stream endpoints work. Do not assume a username is a valid user ID.
4. Inspect current Make scenario state and latest execution, then check the Floot Supabase URL configuration.
5. Continue implementation only after verifying the current state. Keep a concise change log and run real tests after every change.
6. If a tool is unavailable, find a safe alternative and report the actual blocker. Never claim a connection is working without a successful test.

## Security and scope

This bridge is a small, allowlisted read-only MCP surface. Extend it only with narrowly scoped tools and tests. Before adding any write capability, define the exact operation, require confirmation for consequential changes, and preserve existing access controls. Never add a generic SQL execution tool.

## Autonomous execution and usage-limit recovery

The durable task queue is deployed in Supabase. The bootstrap task is queued with ID `e4b98991-15c4-4298-819e-7592aa1e55bc`. Claude should use the queue tools to claim, checkpoint and complete work. If a usage limit interrupts a run, it must save a checkpoint and transition the task to `blocked_usage_limit` with a conservative retry time. A later scheduled run can claim it again after the retry time and lease expiry.

See [CLAUDE_AUTONOMOUS_WORKER.md](./CLAUDE_AUTONOMOUS_WORKER.md) for the recurring Cowork task instructions and safety rules.

**Important:** The queue and MCP tools are deployed, but there is not yet an active Claude connector key, a configured Anthropic API secret, or a scheduled Cowork task created in the user's Claude account. The previously exposed key remains revoked. Do not report autonomous execution as active until the owner completes the one-time Claude-side authorization and a real scheduled run is verified.
