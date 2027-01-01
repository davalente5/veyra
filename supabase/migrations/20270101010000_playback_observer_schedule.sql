-- Owner-only read path: one row per observed listening run (server-side only).
-- Uses our own observed_at, so the result does not depend on what stats.fm's date means.
create or replace view public.v_veyra_observed_plays with (security_invoker = true) as
with m as (
  select *, case when track_id is not distinct from lag(track_id) over w
      and track_name = lag(track_name) over w
      and coalesce(progress_ms >= lag(progress_ms) over w, true)
      and observed_at - lag(observed_at) over w < interval '10 minutes'
    then 0 else 1 end as is_new
  from public.veyra_playback_observations window w as (order by observed_at)
), g as (
  select *, sum(is_new) over (order by observed_at) as run from m
)
select min(observed_at - coalesce(progress_ms, 0) * interval '1 millisecond') as estimated_start,
  max(observed_at) as last_seen, track_id, track_name, artist_names,
  max(progress_ms) as max_progress_ms, max(device_name) as device_name, count(*) as polls
from g group by run, track_id, track_name, artist_names;
revoke all on public.v_veyra_observed_plays from public, anon, authenticated;
revoke all on public.veyra_playback_observations from public;
grant select on public.v_veyra_observed_plays to service_role;

-- Every minute; same Vault secret as veyra-capture.
select cron.schedule('veyra-observe', '* * * * *', $job$
  select net.http_post(
    url := 'https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-observe',
    headers := jsonb_build_object('x-poll-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'veyra_poll_secret')),
    timeout_milliseconds := 45000);
$job$);
