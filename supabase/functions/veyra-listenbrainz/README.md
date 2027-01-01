# veyra-listenbrainz (not deployed)

Copies Demavid's public ListenBrainz listens into `veyra_listenbrainz_listens`. Free; no API key or new secret.
Secondary record only, never written to `listening_events`. ListenBrainz's Spotify link reads the same Spotify
recently-played feed, so it shares Spotify's gaps unless a device scrobbler also submits there.

- POST with `x-poll-secret`; optional body `{"days":3}` (1-30). Re-reads that rolling window; duplicates ignored.
- Needs `veyra_verify_poll_secret` from `feat/capture-vault-poll-auth`. Deploy with `verify_jwt=false`.
- Identity is (listened_at, track, artist): two identical plays in the same second collapse. The same play from
  two clients can differ in timestamp and appear twice; compare `client` before counting.

Deploy needs owner approval: apply the migration, deploy, then a pg_cron job like `veyra-capture`, `*/15 * * * *`.
Rollback: `select cron.unschedule('veyra-listenbrainz');` (dropping the table deletes this history).

Backfill: each run reads at most 5000 listens. If the reply has `more: true`, call again with the same `days` and `"max_ts": <next_max_ts>`.
