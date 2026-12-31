# veyra-listenbrainz (not deployed)
Deploy needs owner approval: apply the migration, deploy with verify_jwt off (own secret check),
then a pg_cron job like `veyra-capture`, schedule `*/15 * * * *`.
Rollback: `select cron.unschedule('veyra-listenbrainz');` then drop the table.
