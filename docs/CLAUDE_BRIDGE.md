# Veyra Claude Bridge

**Status:** Deployed to Supabase as an authenticated, read-only MCP endpoint. Activation is intentionally fail-closed until the owner sets a dedicated token.

## MCP endpoint

`https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-claude-bridge`

Server name: `veyra-claude-bridge`  
Supabase project: `vtgulubfqowbbsafpigh`

## Activate securely

1. In Supabase Dashboard, open **Project Settings → Edge Functions → Secrets** (or the Edge Function Secrets page).
2. Add `VEYRA_MCP_TOKEN` with a newly generated, unique random secret of at least 32 bytes. Do not reuse a Spotify, Supabase, GitHub, or other account credential.
3. Save it. Do not put the token in GitHub, this document, source code, screenshots, or a ChatGPT message.
4. In Claude Web, open **Settings → Connectors → Add custom connector**.
5. Paste the MCP endpoint above.
6. Choose **API key** authentication and **Authorization: Bearer**. Paste the exact same token into Claude's API-key field, then add the connector.
7. Test the `veyra_project_status` tool. The bridge should report archive and playlist counts. If it does not, disconnect it and check the function logs and secret name.

The function is deployed with gateway JWT verification disabled only because it performs its own mandatory bearer-token check. If `VEYRA_MCP_TOKEN` is absent, it returns HTTP 503. If the bearer token is wrong, it returns HTTP 401. Do not remove this check.

## Tools currently exposed

- `veyra_project_status`: read-only counts and latest stored event from allowlisted Veyra tables.
- `statsfm_lookup_profile`: read-only probe of the official stats.fm API for a username; defaults to `demavid`.
- `statsfm_probe_user_id`: read-only probe of profile/recent-stream endpoints for a supplied stats.fm user ID.

No arbitrary SQL, database writes, Spotify playback controls, playlist edits, secret reads, or unrestricted database access are exposed.

## Known stats.fm identity

- Confirmed username: `@demavid`
- Display name shown in user's screenshot: `Davalente`
- User reports stats.fm Plus and lifetime Spotify history import.
- Invite URL supplied: `https://stats.fm/invite/demavid`
- Public profile candidate: `https://stats.fm/demavid`
- The screenshot confirms the username but does not establish the internal API user ID or private-stream API access. Resolve and test those separately. Respect stats.fm privacy settings, authentication and terms. Never treat a public profile response as proof of access to private history.

## Project continuity brief for Claude

Veyra is a private Spotify listening-history archive and analytics project. The user's goal is a more comprehensive and reliable history system than stats.fm, using Spotify, Make, Supabase, Dropbox, and the Veyra application.

### Existing assets and verified state

- Supabase project ref: `vtgulubfqowbbsafpigh`
- Supabase URL: `https://vtgulubfqowbbsafpigh.supabase.co`
- Supabase project is active and healthy.
- Historical Spotify extended-history import completed: 263,511 events, date range 2022-04-25 through 2026-12-27.
- Most recent previously verified total: 263,524 listening events (historical import plus later Spotify recent-played additions).
- Existing tables include `listening_events`, `flowforge_sync_runs`, `flowforge_sync_state`, `flowforge_import_chunks`, `veyra_playlist_registry`, `veyra_playlist_snapshots`, `veyra_playlist_snapshot_items`, and `veyra_playlist_snapshot_chunks`.
- RLS is enabled on listening and playlist archive data. Access is restricted to service role. Never weaken RLS.
- Playlist registry previously contained 1,527 unique playlists. 52 completed snapshots and 5,237 snapshotted items were previously verified; 1,475 playlists still needed snapshots at that checkpoint. Re-check current values before reporting.
- Make live-capture scenario ID `7632594` ("FlowForge | Live Spotify Capture") was active on an hourly schedule. It polls recently played tracks, not true continuous playback. A manual run completed without errors but did not necessarily add a new row.
- Make gap-backfill scenario ID `7635142` is active on-demand.
- Make Free plan allowance is limited; avoid wasteful polling or excessive operations.
- Recent-played records may not include `ms_played`. Never invent play duration.
- Veyra Floot project ID: `b3736c9d-de92-43f2-ae07-0e9ed4415cbb`.
- GitHub repository: `davalente5/veyra`.
- Dropbox archive: `/Veyra/flowforge_historical_import.csv`.
- Floot Supabase URL configuration was previously found incorrect and needed correction. Verify current configuration before assuming fixed.
- User expects Claude Web to continue the integration. The owner must manually add and authorize this connector in Claude after setting the token.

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

1. Call `veyra_project_status` and compare live database counts with the checkpoint above.
2. Call `statsfm_lookup_profile` with `demavid`. Record the exact HTTP status and response shape. If it does not resolve the account, inspect official stats.fm documentation and public profile metadata without guessing IDs.
3. Determine the correct internal stats.fm user ID and verify which read-only profile/recent-stream endpoints work. Do not assume a username is a valid user ID.
4. Inspect current Make scenario state and latest execution, then check the Floot Supabase URL configuration.
5. Continue implementation only after verifying the current state. Keep a concise change log and run real tests after every change.
6. If a tool is unavailable, find a safe alternative and report the actual blocker. Never claim a connection is working without a successful test.

## Security and scope

This bridge is a small, allowlisted read-only MCP surface. Extend it only with narrowly scoped tools and tests. Before adding any write capability, define the exact operation, require confirmation for consequential changes, and preserve existing access controls. Never add a generic SQL execution tool.
