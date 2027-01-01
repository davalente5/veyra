# Proposed replacement for Make scenario 7632594

Not applied. Editing the live scenario needs the owner's approval.

## Change
Trigger + one POST per play becomes two modules per run: one Spotify call, one call to the existing
`ingest_spotify_recently_played` RPC (already used by scenario 7635142; no schema change).
A run costs 2 credits whatever the number of plays. Body mapping is copied from 7635142.

## Schedule (measured on the last year of export history, plays of 30 s or more, about 215/day recently)
| Interval | Plays beyond 50 per interval | Credits to 29 Jan 2027 |
|---|---|---|
| 2 h | 93 of 63,301 (0.15%) | about 716; 610 left on 30 Dec lasts to about 24 Jan |
| 2.5 h | 974 (1.5%) | about 574 |
| 3 h | 3,749 (5.9%) | about 478 |

Recommended: 2 h, and move to the Supabase poller before about 24 January. The figures assume a 50-item
window and fixed buckets; other scenarios also spend credits.

## Why the items are sorted oldest first
The live table has an `AFTER INSERT` row trigger (`trg_veyra_recent_played_state`) that copies each inserted
row's `played_at` into the saved checkpoint, so the last row inserted wins. Spotify returns newest first,
which would leave the checkpoint on the oldest new play of each batch. The Supabase poller takes that value
as its starting point. `sort(...; "asc"; "played_at")` makes the newest play land last.

## Why `after`
The RPC has no export cutoff, so the newest 50 plays could include ones already imported under other
keys. `after` = 2026-12-28T00:00:00Z excludes them. Spotify does not document which 50 it returns if more
than 50 are newer than `after`. After 50+ new plays, check that the newest stored play still advances; if
it stalls, remove `after` (by then the newest 50 are all past the export).

## Limits
- One malformed item (for example a bad `played_at`) rejects the whole batch.
- No gap record. A run with `inserted` = 50 means plays were probably missed; request a new export.
- Repeated errors can make Make deactivate the scenario.
- The RPC is in the database but not in this repository's migrations.

## Test plan
Done offline: `test.sql` (snapshot of the live function on a scratch PostgreSQL database).
Still needed, with approval: import as an inactive copy or edit in place (the Free plan allows 2 active
scenarios), run once, confirm `fetched` matches, `inserted` + skipped adds up, and no new row duplicates an
export row; run again and expect `inserted` 0; then schedule. Also check an empty `items` response.
Rollback: restore the previous scenario version; duplicates are prevented by the same keys.
