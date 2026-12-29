# Veyra

Veyra is a private Spotify listening-history archive and listening-intelligence dashboard.

## Project goals

- Import and preserve the complete Spotify Extended Streaming History archive.
- Capture new listening activity continuously and deduplicate events safely.
- Provide accurate listening analytics, with unknown-duration plays kept separate from known listening time.
- Track data coverage, sync health, and import progress.
- Keep personal listening data private and use free service tiers where practical.

## Current architecture

- **Supabase:** existing FlowForge project `vtgulubfqowbbsafpigh` is the source-of-truth database.
- **Make:** Spotify recently-played capture and an on-demand gap-backfill scenario.
- **Spotify:** source of listening events and playback metadata.
- **Lovable:** initial TanStack Start project and analytics calculation library. Dashboard route is not yet implemented.
- **GitHub:** source repository for project documentation and application code.

## Current status

The Supabase schema and initial analytics views exist. The listening table currently contains 12 live/API events. The 263,511-row historical archive import is still pending and has not been imported. Make scenarios are active, but live capture must be verified by observing new rows in Supabase. No production Veyra deployment exists yet.

See [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) for the detailed status, constraints, and remaining work.

## Security

- Keep Supabase service-role credentials and Spotify tokens server-side only.
- Do not weaken row-level security or expose personal listening data to anonymous users.
- Do not create a replacement database or enable Lovable Cloud Database.
- Preserve raw source events and verify imports before treating the archive as complete.
