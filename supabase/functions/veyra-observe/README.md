# veyra-observe
Now-playing fallback using stats.fm (unofficial; may change without notice).
Observations are never completed streams and never written to `listening_events`.
- Scheduler (applied 1 Jan 2027, owner approved): `20270101010000_playback_observer_schedule.sql` (pg_cron, every minute, 45 s timeout, Vault secret `veyra_poll_secret`).
- Read path (same migration): view `v_veyra_observed_plays`, service_role only.
- Monitor: `cron.job_run_details` and `net._http_response`.
- Deployed with JWT verification off; the Vault secret is the check. Rows are samples, so a retry adds one.
- Rollback (keeps the data): `select cron.unschedule('veyra-observe');`
