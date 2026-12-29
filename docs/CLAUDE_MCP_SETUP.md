# Veyra MCP for Claude Web

## Purpose

Veyra MCP is the remote Model Context Protocol bridge for Claude Web. It uses the existing Supabase project as Veyra's source of truth. The initial release exposes read-only project health and public stats.fm profile investigation tools. It does not edit Spotify playlists, change listening data, access private stats.fm credentials, or expose Supabase service-role credentials.

## Live endpoint

- MCP URL: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`
- Health URL: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp/health`
- Transport: Streamable HTTP, JSON-RPC 2.0 over POST.
- Authentication: dedicated Veyra MCP API key, sent as `Authorization: Bearer <key>`.
- Edge Function: `veyra-mcp`, currently deployed as version 1.

The Edge Function has Supabase platform JWT verification disabled only because it implements its own API-key authentication on every POST. The API key is never stored in plaintext in Postgres. Only its SHA-256 digest is stored in `public.veyra_mcp_api_keys`; RLS is enabled and all direct access is revoked from anon/authenticated/public. The function uses the Supabase service-role secret only server-side to verify the digest and read approved data.

## Claude Web connection

1. Open Claude Web and go to **Customize → Connectors**.
2. Choose **Add custom connector**.
3. Name it `Veyra`.
4. Enter the MCP URL above.
5. Select API key authentication if offered. Send the key as **Authorization: Bearer**.
6. Paste the one-time Veyra MCP key supplied privately by the project owner.
7. Add the connector, then connect/authorize it.
8. In a new Claude conversation, enable Veyra under the **+ → Connectors** menu.
9. Ask Claude to call `veyra_health` and `statsfm_resolve_public_profile` for username `demavid`.

If Claude's connector UI does not expose API-key authentication, do not switch to unauthenticated access. Use an OAuth-based connector implementation instead.

## Initial tools

### `veyra_health`
Read-only live counts for:
- `listening_events`
- `veyra_playlist_registry`
- `veyra_playlist_snapshots`
- Most recent stored listening event

### `statsfm_resolve_public_profile(username)`
Read-only public profile investigation:
- Checks the public stats.fm profile page.
- Tests the documented production API profile route using the supplied username as a candidate identifier.
- Reports HTTP status, page metadata and any user-ID candidates exposed in page HTML.
- Does not claim that a username is an internal API user ID.
- Does not log into stats.fm or request Spotify tokens.

## Current stats.fm facts

- Username: `demavid`
- Display name: `Davalente`
- User has confirmed stats.fm Plus and lifetime Spotify history import.
- Public profile URL: `https://stats.fm/demavid`
- Official production API documents `GET /api/v1/users/{userId}/profile` and stream endpoints. The internal `userId` must still be resolved and verified before using account-specific API routes.
- Public profile visibility depends on stats.fm privacy settings.

## Security and scope

- Never place Supabase service-role keys, Spotify refresh tokens, or stats.fm session credentials in source control, prompts, browser code, or Claude connector fields.
- Never weaken RLS.
- Never enable public signup or expose private listening rows to anonymous users.
- Keep MCP tools read-only until explicit review and separate authorization for any future write tool.
- Keep API key digests only. Rotate by issuing a new random key, storing its digest, validating it, then revoking the old row.
- Do not treat recent-playback observations as confirmed completed streams or invent `ms_played`.
- Do not publish the Veyra dashboard publicly as a side effect of enabling MCP.

## Verification checklist

- [x] Supabase project is ACTIVE_HEALTHY.
- [x] Dedicated API-key table created with RLS enabled and no anon/authenticated grants.
- [x] Edge Function `veyra-mcp` deployed, JWT platform check disabled only because request-level API-key validation is implemented.
- [x] API-key digest stored in Supabase, not plaintext.
- [x] GitHub source and setup documentation committed.
- [ ] HTTP health endpoint smoke-tested from an external client.
- [ ] Authenticated MCP initialize and tools/list tested.
- [ ] Claude Web connector manually added and authorized by the owner.
- [ ] `veyra_health` verified from Claude.
- [ ] stats.fm profile internal ID resolved and identity checked.
- [ ] stats.fm stream endpoint access tested and data reconciled against Veyra's existing archive.

## Important limitation

A successful deployment is not the same as a working Claude connection. Claude must be manually authorized by the owner, and the HTTP/MCP handshake still needs a real client test. The current stats.fm tool is an investigation tool, not proof of full stats.fm data import.
