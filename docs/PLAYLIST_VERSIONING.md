# Veyra playlist versioning

## What is stored

- `veyra_playlist_registry` records the current Spotify playlist metadata and snapshot ID.
- `veyra_playlist_snapshots` stores each dated playlist version and its Spotify snapshot ID.
- `veyra_playlist_snapshot_items` stores the exact item order, URIs, titles, creators, albums/shows, durations, added dates when available, item type, local-item flag, and compact source metadata.
- `veyra_playlist_snapshot_chunks` stores idempotent page checkpoints for large playlists.

All four tables have RLS enabled and no public or authenticated access. The Supabase service role is the only database role granted access.

## Capture and safety

The on-demand Make scenario **Veyra | Snapshot Playlist Before Edit**:
1. Reads current playlist metadata and its Spotify snapshot ID.
2. Creates or resumes a Veyra snapshot.
3. Fetches Spotify playlist items in pages of 60.
4. Writes each page with a deterministic chunk index and content hash.
5. Finalizes only after the declared item count and contiguous positions are verified.

A replay of the same page is safe. A page with different content under an existing chunk index is rejected. If Spotify's snapshot ID has not changed, a completed snapshot is reused after comparing its stored items. This makes it suitable to call before a playlist edit.

The SQL comparison function `compare_veyra_playlist_snapshots(old_id,new_id)` reports additions, removals and position changes, including repeated occurrences of the same track. Restoring a captured version must be treated as a playlist edit and should always be preceded by a new snapshot.

## Current coverage (2026-12-29)

- Spotify returned 1,529 playlist entries; Veyra stored 1,527 unique playlist IDs in the registry.
- 51 completed baseline snapshots currently cover 5,034 playlist items.
- The `pm/` playlist was captured in 51 pages, including its final partial page, and verified at 3,021 items.
- The first 50 playlist entries from the initial listing were snapshotted; two additional playlists (including Release Radar) were captured using the reusable before-edit workflow.
- 1,475 registered playlists do not yet have a stored item snapshot. They remain available in the registry and can be snapshotted on demand before edits. The initial baseline was not falsely represented as covering every playlist.

No Spotify playlist contents were edited during this setup.
