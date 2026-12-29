# Veyra

Veyra is a private Spotify listening-history archive and listening-intelligence dashboard designed to preserve and analyze the user's listening history with greater depth and transparency.

## Project goals

- Preserve the complete Spotify Extended Streaming History archive.
- Capture new listening activity and reconcile gaps without silently losing events.
- Keep raw observations separate from confirmed completed streams.
- Never invent listening duration when the source does not provide it.
- Provide accurate stream counts, listening minutes, trends, rankings, repeat behaviour, discovery analytics and data-quality diagnostics.
- Track playlist metadata and dated snapshots so saved versions can be compared and restored when a snapshot exists.
- Keep personal listening data private and prefer free/low-cost infrastructure.

## Current architecture

- **Supabase:** existing FlowForge project `vtgulubfqowbbsafpigh` is the source-of-truth database.
- **Make:** Spotify recently-played capture, gap backfill and playlist snapshot workflows.
- **Spotify:** primary listening activity and playlist source.
- **Dropbox:** canonical historical CSV and source archive.
- **Floot:** private Veyra dashboard project `b3736c9d-de92-43f2-ae07-0e9ed4415cbb`.
- **GitHub:** project documentation and Supabase Edge Function source.
- **Veyra MCP:** authenticated remote MCP Edge Function for Claude Web, deployed in the existing Supabase project.

## Current status (2026-12-29)

- The historical archive contains **263,511** imported events, dated 2022-04-25 through 2026-12-27.
- The latest known database total is **263,524** listening events, including subsequent Spotify recent-played records. Verify live counts with the `veyra_health` MCP tool rather than relying on this snapshot.
- Playlist registry contains 1,527 unique playlist IDs; 52 completed snapshots contain 5,237 items. Snapshot coverage is not complete across every playlist.
- The hourly Make capture scenario is active, but continuous live observation and gap-free capture are not yet proven.
- The Floot dashboard has a working overview API and a clean typecheck from its last verified build. Its Supabase URL configuration still needs correction and real-data verification.
- The Veyra MCP Edge Function is deployed. Claude Web authorization and end-to-end MCP testing remain pending.
- stats.fm username is `@demavid` (display name Davalente); Plus and lifetime history import are user-confirmed. The internal stats.fm API user ID and account-specific API access remain unverified.
- Veyra is not publicly published as a production dashboard.

## Security

- Keep Supabase service-role credentials and Spotify/stats.fm tokens server-side only.
- Do not weaken row-level security or expose private listening data to anonymous users.
- Do not create a replacement database or enable a second cloud database.
- MCP uses a dedicated API key whose SHA-256 digest is stored in a service-role-only table. Never commit the plaintext key.
- Keep MCP tools read-only until separately reviewed and authorized.
- Preserve raw source events and verify imports before treating them as complete.

## Documentation

- [Detailed project status](docs/PROJECT_STATUS.md)
- [Playlist versioning](docs/PLAYLIST_VERSIONING.md)
- [Claude Web MCP setup and security](docs/CLAUDE_MCP_SETUP.md)
