# veyra-capture (tested with simulated services, NOT deployed)

Polls Spotify Recently Played from a Supabase Edge Function, as a replacement for Make scenario 7632594.
No table changes: it uses `listening_events`, `flowforge_sync_runs` and one `flowforge_sync_state` row (`veyra_capture`).

## Behaviour
| Case | Handling |
| --- | --- |
| Overlap | Reprocesses the checkpoint timestamp so a different track at the same instant is retained; matches stored plays on time + track and relies on unique keys to ignore the already-stored play |
| Pagination | Follows `next` until the prior checkpoint is actually reached, at most 5 pages; a short page or missing `next` is not proof of completeness |
| Prior checkpoint not reached | Run is `failed` with `history_gap`, but every available play is stored, the cursor advances and the hole is appended to `state.gaps` for later reconciliation with a Spotify export. If storing fails, the cursor is held and no gap is recorded |
| Cursor | First run seeds from the maximum `played_at` already stored in `listening_events` for `spotify_recently_played`; it does not trust the legacy trigger-maintained JSON pointer because late inserts can move that pointer backwards. Advances only after the old boundary is reached and every newer row is stored |
| Killed run | Marked `failed / interrupted` after 5 minutes; the next run refetches |
| Rotated refresh token | Encrypted with `TOKEN_KEY` (AES-GCM) and saved immediately in the restricted credential table |
| `invalid_grant` | Stops calling Spotify until the owner reconnects through Veyra OAuth |
| 401 | Refresh once |
| 429 | Waits up to 10 s; otherwise, or on quota errors, skips runs until `Retry-After` |
| 5xx, network, timeout | Three attempts with backoff |
| Rejected row | Inserted row by row; counted in `failed`, cursor held |

Run columns: `fetched_count`, `inserted_count`, `duplicate_count`. In `metadata`: `failed`, `skipped`
(`invalid`, `unsupported`, `before_cutoff`), `late` (new plays older than the prior cursor), `pages`, `error_code`, `possible_gap`.
Skipped calls (run in progress, rate limited) are reported in the response and write no run row.
`raw_event` holds catalogue track length and context only. `ms_played` stays null.

## Execution budget

Each invocation starts its deadlines at worker entry, gives Spotify polling a 90-second budget, and applies a separate 140-second deadline to all network work, reserving the final 10 seconds of Supabase Edge Functions' 150-second wall-clock allowance for runtime/response cleanup. Requests and retry backoff are bounded by the relevant deadline. If the Spotify budget expires before the previous cursor is reached, already-fetched plays are stored, the unprocessed interval is recorded in `state.gaps`, and the cursor advances so later runs can continue. If the checkpoint was reached but tie pagination remains incomplete, the cursor is held for an idempotent retry. The wider deadline still bounds event writes, state/run commits, and lease release. The regression suite simulates slow Spotify pages and verifies the partial-progress path.

## Limits
- Spotify's reference says recently played does not support podcast episodes. Get episodes from the Extended
  Streaming History export. Currently-playing observations would not be completed streams, so none are collected.
- The official API reference caps each response at 50 and documents `before`/`after` cursors. In a read-only check against this project, following the returned `before` cursor produced an empty second page. Treat older-page recovery as unverified for this account; do not assume that every historical gap can be paged back into view.
- Spotify documentation or community pages mention a 30-second minimum, but stats.fm's synced data suggests
  skips can appear. Unverified, so the schedule assumes every play counts.

## Schedule: every 10 minutes
In the imported history, plays over 30 s never exceeded 49 in an hour. Counting all plays, more than 50 fell
within 60 minutes on 192 of 1,138 days, and within 15 minutes on 33 days and within 10 minutes on 20 days (bulk skipping can still outrun any schedule).
The 10-minute figures: at most 12 plays over 30 s, at most 324 counting all plays. This is measured from export
timestamps with a trailing SQL window; it lowers the risk of loss but does not prevent it.

## Owner setup (each needs approval)
1. Create the Spotify Developer app and register exactly:
   `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-spotify-oauth/callback`.
   The website field is optional. Authorise the app with `user-read-recently-played`.
2. Before OAuth can be enabled, create/verify the owner's Supabase Auth identity and configure
   `SPOTIFY_OWNER_AUTH_USER_ID` to that user UUID and `SPOTIFY_ALLOWED_ACCOUNT_ID` to the approved Spotify
   account ID. Configure `SPOTIFY_OAUTH_START_ORIGIN` to the exact HTTPS origin of the authenticated Veyra
   client. The OAuth function requires all three settings and checks the owner JWT through Supabase Auth;
   it fails closed if any is missing. Do not infer the Spotify ID from a display name.
3. Set Edge Function secrets `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `TOKEN_KEY`, and `POLL_SECRET`.
   `TOKEN_KEY` and `POLL_SECRET` should be independently generated random values of at least 32 characters.
   Never put values in chat or git.
4. Apply `20270101170000_spotify_oauth_control_plane.sql` and
   `20270101171000_spotify_oauth_refresh_lease.sql` before deploying the updated `veyra-spotify-oauth` and
   `veyra-capture` functions. OAuth stores owner identity and expected credential revision with its
   one-time state, checks the allowlisted Spotify account, and uses compare-and-swap writes while holding
   the capture lease. Refresh-token rotation also validates the current lease inside its RPC and uses
   revision CAS. A failed refresh-token persistence marks the previous token for reauthorization rather
   than blindly retrying it. Keep gateway JWT verification disabled for this function because Spotify's
   callback cannot supply a Supabase JWT; the function verifies the owner's access token itself. This does
   not make `/start` anonymous.
5. The authenticated Veyra client must initiate `/start` as a top-level form POST with
   `Content-Type: application/x-www-form-urlencoded`, the Supabase access token in the `access_token` body
   field, and an `Origin` exactly matching `SPOTIFY_OAUTH_START_ORIGIN`. The function verifies the token,
   sets the callback cookie, and redirects the browser to Spotify. Do not use a cross-origin `fetch`, put
   the token in a URL, or expose `/start` as an anonymous link. No Veyra launch UI/client is included here;
   do not enable OAuth until an authenticated client implements this contract. The callback confirms
   success without displaying tokens.
6. Verify the credential row exists and the Spotify account/scope are correct before enabling scheduled capture.
7. Enable the `pg_cron` and `pg_net` extensions (not installed as of 2026-12-30, despite older project notes),
   then store the poll secret in Vault and schedule:

```sql
select vault.create_secret('<poll secret>', 'veyra_poll_secret');
select cron.schedule('veyra-capture', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-capture',
    headers := jsonb_build_object('x-poll-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'veyra_poll_secret')),
    timeout_milliseconds := 145000);
$$);
```

Supabase notes that database login roles can read `pg_net` request headers while a request is queued.

## Scheduler and caller timeout

The live FlowForge project currently has `supabase_vault`, but neither `pg_cron` nor `pg_net` is installed. The SQL scheduling example below is therefore a proposal, not something that can run yet; enabling those extensions is a production change.

If using `pg_cron` + `pg_net`, the request timeout must exceed the worker's 140-second overall deadline. The example uses 145 seconds. Current pg_net documentation describes a configurable `pg_net.max_timeout_ms` (600,000 ms by default in current versions); confirm the installed version and effective setting before enabling it. The connected project session reports `statement_timeout=120000ms`, so verify the background worker's effective timeout before relying on a 145-second request.

A Make alternative is viable only if the caller's runtime can wait at least 145 seconds. Make custom apps default to 40 seconds but can be configured up to 300 seconds; most standard modules have 40- or 60-second runtime limits. The existing Veyra Read-Only MCP toolbox is 40 seconds and is not suitable for this worker. The legacy importer HTTP module's 300-second timeout field is not proof that its platform runtime will wait 145 seconds. A dedicated long-timeout custom app or a tested pg_cron/pg_net caller is required; neither has been configured.

## Rollout and rollback
Run beside Make for 48 hours and compare runs, then switch off Make live capture.
Rollback: `select cron.unschedule('veyra-capture');` and re-enable Make. If rolling back the OAuth
control-plane release, disable OAuth and capture rather than restoring pre-control-plane function code,
which does not enforce the owner, lease, or credential-revision checks. Keep the additive migration and
RPCs in place; do not remove them as part of application rollback.

## Before relying on it
Run against local PostgREST 12.2.8 and PostgreSQL 17, matching the production major version, but never against real Spotify or FlowForge.
Rows it writes carry `raw_event->>'captured_by' = 'veyra-capture'`, so they can be audited. Check the first runs by hand.

## Local rehearsal (no cloud access)
Load `rehearsal/schema.sql` into an empty local database (never FlowForge), start PostgREST with a JWT secret,
then: `PGRST_URL=http://127.0.0.1:3000 SERVICE_JWT=<local jwt> node supabase/functions/veyra-capture/rehearsal/run.mjs`

## Tests
`node --test supabase/functions/veyra-capture/capture.test.mjs supabase/functions/veyra-spotify-oauth/oauth.test.mjs`.

## Plays sharing a timestamp

`before` is exclusive and Spotify documents no ordering for tied `played_at` values. When the poller
follows `next`, it asks for `before = oldest + 1` so the boundary timestamp is returned again, and
drops the repeats. If that returns nothing new, it follows Spotify's own `next` URL.

If an overlap returns a full page (50) containing only the same timestamp and no new
plays, the poller marks `timestamp_tie_overflow` and holds the cursor. It still
normalises and stores the known unique rows from the fetched pages before reporting
the ambiguity; repeated polls are idempotent. The API exposes no offset or secondary
tie-break cursor, so it cannot safely prove whether additional plays at that exact
millisecond were omitted. A 50-item same-millisecond page is therefore an ambiguity
signal, not proof that a 51st play exists.

Not covered, and not verifiable from the documentation:

- more plays at one timestamp than fit on a page (50);
- ties that fall outside whatever history Spotify is willing to return (community reports say 50 items);
- the same track twice at the same millisecond, which is stored once;
- late-arriving plays can only be recovered when Spotify includes them in the pages returned during the current poll; the poller now reconciles all fetched pages, including records older than the saved cursor. It cannot recover records outside Spotify's returned window.
