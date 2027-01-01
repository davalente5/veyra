-- Owner-only read path: one row per observed listening run (server-side only).
-- stats.fm's date is the snapshot time, so the start is estimated from progress.
create or replace view public.v_veyra_observed_plays with (security_invoker = true) as
with m as (
  select *, case when track_id is not distinct from lag(track_id) over w
      and track_name = lag(track_name) over w
      and progress_ms >= lag(progress_ms) over w
      and observed_at - lag(observed_at) over w < interval '10 minutes'
    then 0 else 1 end as is_new
  from public.veyra_playback_observations window w as (order by observed_at)
), g as (
  select *, sum(is_new) over (order by observed_at) as run from m
)
select min(played_at - coalesce(progress_ms, 0) * interval '1 millisecond') as estimated_start,
  max(played_at) as last_seen, track_id, track_name, artist_names,
  max(progress_ms) as max_progress_ms, max(device_name) as device_name, count(*) as polls
from g group by run, track_id, track_name, artist_names;
revoke all on public.v_veyra_observed_plays from anon, authenticated;
grant select on public.v_veyra_observed_plays to service_role;

-- Every minute; same Vault secret as veyra-capture.
select cron.schedule('veyra-observe', '* * * * *', $job$
  select net.http_post(
    url := 'https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-observe',
    headers := jsonb_build_object('x-poll-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'veyra_poll_secret')),
    timeout_milliseconds := 30000);
$job$);
