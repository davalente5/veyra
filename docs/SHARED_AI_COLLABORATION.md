# Veyra Shared AI Collaboration

Last updated: 2026-12-29

## Goal

ChatGPT and Claude should work from the same Veyra source of truth: project brief, repository, Supabase archive, Make workflows, Spotify integration, stats.fm investigation, Dropbox history, and app implementation. Each assistant must verify actions and record changes so the other can continue without repeating work.

## Current Veyra MCP server

Canonical endpoint:
`https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`

Health route:
`https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp/health`

Current deployed function: `veyra-mcp`, ACTIVE, version 3. It exposes 10 bounded read-only tools: `veyra_health`, `listening_history_summary`, `search_listening_history`, `get_analytics`, `get_playlist_registry`, `get_playlist_snapshots`, `get_playlist_snapshot_items`, `get_import_status`, `get_sync_runs`, and `statsfm_resolve_public_profile`.

Authentication: custom bearer token checked by SHA-256 hash against `public.veyra_mcp_api_keys`. The Supabase gateway JWT check is disabled because the function performs its own authentication. The key table has RLS enabled. Never expose the Supabase service-role key or raw connector credentials.

The previous connector key was unused (`last_used_at` was null) and has been revoked because it appeared in chat history. No active Claude connector key currently exists. The owner must generate a fresh high-entropy token privately, insert only its SHA-256 hash into `public.veyra_mcp_api_keys`, then paste the raw token directly into Claude's connector settings. The `pgcrypto` extension is installed in schema `extensions`.

The MCP remains read-only apart from updating `last_used_at` for authentication bookkeeping. It does not expose arbitrary SQL, writes, Make control, Spotify control, GitHub editing, Dropbox operations, or Claude-to-ChatGPT messaging.

## Best shared-access architecture

Use provider-native connectors wherever possible, and use the Veyra MCP server as the project-specific coordination layer.

1. **Supabase:** Add the official Supabase MCP server to Claude using OAuth at `https://mcp.supabase.com/mcp`. Select only the Veyra project where supported. This is preferable to exposing the database service-role key through a custom MCP. Keep RLS intact and inspect the permissions Claude requests.
2. **GitHub:** Add the official GitHub connector in Claude and grant access to `davalente5/veyra`. Use repository permissions to allow code and documentation work. Protect the default branch and review diffs before merges.
3. **Make:** Connect Make's official MCP/connector in Claude if available in the Claude connector directory. A Make toolbox can expose selected scenarios as MCP tools, but the current Make team has no toolbox configured. Create a narrowly scoped Veyra toolbox only after reviewing which scenarios/actions it will expose.
4. **Dropbox:** Connect Dropbox directly in Claude if its connector is available, granting access only to the Veyra project folder where possible.
5. **Spotify:** Use an official Spotify connector if Claude offers one. Do not share Spotify OAuth refresh tokens. Preserve the distinction between recent-played API events and live playback observations.
6. **Veyra MCP:** Keep this server for project-specific read APIs, stats.fm resolution, data-quality reports, and later narrowly scoped workflows. Add individual capabilities rather than generic unrestricted SQL or shell execution.

Provider-native connectors require the user to authorize each service inside Claude. A ChatGPT connector does not automatically grant the same connection to Claude.

## Claude-to-ChatGPT conversation bridge

The current ChatGPT runtime cannot control a Claude Web session or inject messages into the user's Claude account. A supported alternative is a Veyra-hosted relay using the Anthropic Messages API. This requires an Anthropic API key and billing-enabled API access, which is separate from a Claude Web subscription.

If the owner chooses this route:
- Store the Anthropic API key only in Supabase/Vercel server-side secrets.
- Add a dedicated, authenticated endpoint that forwards user messages to the Anthropic API.
- Return Claude's response to the current Veyra/ChatGPT UI.
- Add request limits, usage/cost caps, logging with sensitive content redacted, and a kill switch.
- Do not claim this is the user's Claude Web conversation. It is Claude model access through the API.

No Anthropic API key is currently configured or available to this project. Do not ask the user to paste it into chat; use a secure provider secret-setting flow.

## Autonomy and safety

- Background data capture and sync must run in Make/Supabase infrastructure, independently of ChatGPT or Claude message limits.
- Scheduled AI tasks are best-effort and cannot guarantee that ChatGPT or Claude will wake and execute indefinitely.
- Both assistants may inspect and make routine, reversible project corrections when the exact scope is clear.
- Require explicit approval for destructive database changes, credential rotation/revocation, playlist edits, publishing, public exposure, paid usage, or changes that can lose data.
- Use backups/checkpoints before migrations or bulk writes; run typecheck/tests and verify the live result.
- Never expose service-role keys, OAuth refresh tokens, API keys, or raw connector bearer tokens in prompts, source code, GitHub, logs, or project documentation.
- Keep a shared changelog with timestamp, files/tables/scenarios changed, reason, verification evidence, and rollback path.
- Do not let two agents modify the same file or workflow concurrently. Use branches/commits and serialize changes.

## Existing project facts to preserve

- Supabase project ref: `vtgulubfqowbbsafpigh`
- Supabase URL: `https://vtgulubfqowbbsafpigh.supabase.co`
- Veyra Floot project: `b3736c9d-de92-43f2-ae07-0e9ed4415cbb`; preview is ready, app remains unpublished, and next publish is internal behind Floot sign-in.
- Floot Free daily build-action limit is exhausted and resets at `2026-12-30T16:00:00Z` (17:00 Africa/Lagos). Floot reads/edits are blocked until reset. The earlier `SUPABASE_URL` configuration issue remains uncorrected.
- GitHub repository: `davalente5/veyra`
- stats.fm username: `@demavid`; display name shown in supplied screenshot: `Davalente`.
- stats.fm Plus and lifetime Spotify history import are user-reported. The username is confirmed, but the internal stats.fm user ID and private-history API access remain unverified.
- Historical Spotify import completed with 263,511 rows, spanning 2022-04-25 through 2026-12-27. Latest verified database count is 263,524 events: 263,511 extended-history rows and 13 recent-played rows.
- Latest verified playlist counts are 1,527 registry entries, 52 snapshots and 5,237 snapshot items.
- The current Queue Time Capsule playlist has 88 items. Snapshot `e51a450d-1ab9-4668-9814-285d1f5dc5a8` was saved after the latest edit; the version-summary view confirms it matches the current Spotify playlist. The prior 86-item version remains preserved.
- Make live-capture scenario `7632594` remains an hourly recently-played poll, not continuous playback observation. A manual run at 19:45:53 UTC succeeded but added no event; the newest stored event remained 2026-12-29 18:06:26.801 UTC. Gap-backfill scenario `7635142` is active on-demand and its latest run fetched zero new plays.
- Keep playback observations separate from confirmed completed streams; never invent `ms_played`.
- RLS is enabled on archive tables. Never weaken it.

## Immediate next steps

1. Owner generates a fresh high-entropy MCP key privately, inserts only its SHA-256 hash into `public.veyra_mcp_api_keys`, and connects Claude to the Veyra MCP endpoint with Authorization: Bearer. Verify `veyra_health`, `listening_history_summary`, and `statsfm_resolve_public_profile` from Claude.
2. Add official Supabase and GitHub connectors to Claude. Explore Make and Dropbox connector availability in Claude and authorize only relevant accounts.
3. Test stats.fm public profile resolution for `demavid`; resolve its internal user ID through documented/official means, then compare accessible public/recent stream data. Respect privacy and terms; no private scraping or access bypass.
4. Use the newly deployed bounded MCP read tools to inspect archive data, analytics, playlist registry/snapshots, imports and sync runs. Add write tools only for well-defined idempotent operations with validation and confirmation.
5. Correct and verify the Floot Supabase URL configuration and Veyra dashboard data consistency.
6. Build and test the Anthropic API relay only after a secure Anthropic API key is configured and the owner accepts API usage costs.
7. Move durable capture/sync into backend schedules, monitor execution, and report gaps honestly.

## Current limitations

- Claude has not yet been shown to connect successfully to the Veyra MCP endpoint.
- The Veyra MCP now has 10 bounded read-only tools, but the previous connector key was revoked and a new private key must be created before Claude can connect.
- No Make toolbox exists in the connected Make team at the last check.
- No Anthropic API key is configured; Claude Web cannot be directly controlled from this ChatGPT conversation.
- No cross-agent autonomous scheduler has been verified. Infrastructure jobs can run independently, but LLM agents cannot be promised to self-start or coordinate continuously without a supported runtime.
