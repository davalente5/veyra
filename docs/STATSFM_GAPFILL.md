# stats.fm gap filler (not deployed)

A fallback capture path that can work without a Spotify developer app or Make credits. It is optional; the deployed Spotify capture worker remains the primary source.

- Reads `/users/{id}/streams/recent` from stats.fm's public API. This route is undocumented and unsupported; it may change or be blocked, and it works only while the profile's recent streams are public.
- Insert-only, `source = statsfm_public`; `ms_played` is always left null. The stats.fm duration is preserved in `raw_event` and is not treated as confirmed Spotify listening time.
- Suppresses cross-source duplicates only when both Spotify track URI and timestamp are within two seconds. A different track in the same time window is retained.
- Treats the imported Extended History cutoff separately and compares track identity around the boundary.
- Holds recent plays for three hours to let the primary Spotify collector capture them first.
- `possible_gap` is a heuristic warning, not proof of missing history. One response from the undocumented recent endpoint is not guaranteed to be complete; the implementation has no verified pagination or truncation signal.
- The intended stats.fm profile ID has not yet been proven against the owner's public profile. Do not guess it from the display name or assume a username is the API ID.

## Readiness

This PR is still a proposal, not production-ready. Node unit tests do not prove real PostgREST behavior. Before any deployment, run a disposable local PostgREST/Supabase rehearsal covering schema constraints, RLS/service-role grants, upsert response shapes, empty responses, replay, and a two-different-tracks-within-two-seconds case. Verify the intended profile ID and recent endpoint shape against the owner's public profile.

## To enable (separate owner approval required)

1. Resolve and verify the stats.fm profile ID and public recent-stream visibility.
2. Complete the disposable PostgREST rehearsal and a read-only endpoint completeness test.
3. Review least-privilege deployment secrets and scheduler authentication.
4. Only then consider deploying `veyra-statsfm` as a fallback. Do not disable the primary Spotify worker or Make collector.
