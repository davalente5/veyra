# stats.fm gap filler (not deployed)

A fallback capture path that needs no Spotify developer app (which requires the owner to have Premium) and no Make credits.

- Reads `/users/{id}/streams/recent` on stats.fm's public API. The route is undocumented and unsupported; it can change or be blocked, and it works only while the profile's recently-played stays public.
- Insert-only, `source = statsfm_public`, `ms_played` left null. The stats.fm duration is kept in `raw_event`.
- Skips anything within 2 s of a stored play (any source), anything inside the extended-history range, and plays younger than 3 h so the primary capture goes first.
- `possible_gap` is true when the whole fetched window is new: run it more often.

Known limit: if stats.fm and Spotify report different track IDs for one play, a later Spotify capture dedupes by exact key only and could add a second row. The 3 h delay makes this unlikely while the primary capture is healthy.

## To enable (owner approval needed)
1. Deploy `veyra-statsfm` with secrets `POLL_SECRET` and `STATSFM_USER_ID`.
2. Schedule a POST with the `x-poll-secret` header every 3 hours (pg_cron + pg_net, both not yet enabled on the project).
