# veyra-observe (not deployed)
Now-playing fallback using stats.fm (unofficial; may change without notice).
Scheduler (apply only with owner approval): copy the `veyra-capture` pg_cron job,
same Vault secret in `x-poll-secret`, function URL `veyra-observe`, schedule `*/2 * * * *`.
Rollback: `select cron.unschedule('veyra-observe');` then drop the table.
