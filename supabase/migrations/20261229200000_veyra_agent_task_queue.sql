-- Veyra autonomous Claude task queue and durable checkpoints
-- Applied to the hosted project on 2026-12-29. Keeps work resumable across
-- Claude session boundaries and usage-limit pauses without bypassing limits.

create table if not exists public.veyra_agent_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 180),
  description text not null check (char_length(description) between 10 and 12000),
  acceptance_criteria jsonb not null default '[]'::jsonb,
  priority smallint not null default 3 check (priority between 1 and 5),
  status text not null default 'queued' check (status in ('queued','running','blocked_usage_limit','blocked_dependency','needs_approval','paused','completed','failed','cancelled')),
  autonomy_mode text not null default 'reversible_changes' check (autonomy_mode in ('read_only','reversible_changes','approval_required')),
  allowed_actions jsonb not null default '[]'::jsonb,
  checkpoint jsonb not null default '{}'::jsonb,
  task_context jsonb not null default '{}'::jsonb,
  current_step text,
  worker_id text,
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  next_run_at timestamptz not null default now(),
  usage_limit_kind text check (usage_limit_kind is null or usage_limit_kind in ('session','weekly','unknown')),
  usage_reset_at timestamptz,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  last_error text,
  result_summary text,
  result_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists veyra_agent_tasks_ready_idx
  on public.veyra_agent_tasks (priority asc, next_run_at asc, created_at asc)
  where status in ('queued','blocked_usage_limit','blocked_dependency','running');
create index if not exists veyra_agent_tasks_status_updated_idx
  on public.veyra_agent_tasks (status, updated_at desc);

create table if not exists public.veyra_agent_task_events (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.veyra_agent_tasks(id) on delete cascade,
  worker_id text,
  event_type text not null check (event_type in ('created','claimed','heartbeat','checkpoint','usage_limited','resumed','blocked','approval_requested','completed','failed','cancelled','note')),
  message text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists veyra_agent_task_events_task_idx
  on public.veyra_agent_task_events (task_id, created_at desc);

create table if not exists public.veyra_agent_runtime (
  runtime_key text primary key,
  runtime_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.veyra_agent_tasks enable row level security;
alter table public.veyra_agent_task_events enable row level security;
alter table public.veyra_agent_runtime enable row level security;
revoke all on public.veyra_agent_tasks from anon, authenticated;
revoke all on public.veyra_agent_task_events from anon, authenticated;
revoke all on public.veyra_agent_runtime from anon, authenticated;
grant all on public.veyra_agent_tasks to service_role;
grant all on public.veyra_agent_task_events to service_role;
grant all on public.veyra_agent_runtime to service_role;
grant usage, select on sequence public.veyra_agent_task_events_id_seq to service_role;

create or replace function public.claim_next_veyra_agent_task(p_worker_id text, p_lease_seconds integer default 900)
returns setof public.veyra_agent_tasks
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_worker_id is null or length(trim(p_worker_id)) < 3 or length(p_worker_id) > 120 then
    raise exception 'Invalid worker_id';
  end if;
  if p_lease_seconds < 60 or p_lease_seconds > 3600 then
    raise exception 'Lease must be between 60 and 3600 seconds';
  end if;
  return query
  with candidate as (
    select t.id
    from public.veyra_agent_tasks t
    where (
      (t.status in ('queued','blocked_dependency') and t.next_run_at <= now())
      or (t.status = 'blocked_usage_limit' and t.next_run_at <= now())
      or (t.status = 'running' and t.lease_expires_at < now())
    )
    and t.attempt_count < t.max_attempts
    order by t.priority asc, t.next_run_at asc, t.created_at asc
    for update skip locked
    limit 1
  )
  update public.veyra_agent_tasks t
  set status = 'running',
      worker_id = p_worker_id,
      lease_expires_at = now() + make_interval(secs => p_lease_seconds),
      heartbeat_at = now(),
      attempt_count = t.attempt_count + 1,
      started_at = coalesce(t.started_at, now()),
      updated_at = now(),
      usage_limit_kind = null,
      usage_reset_at = null
  from candidate c
  where t.id = c.id
  returning t.*;
end;
$$;
revoke all on function public.claim_next_veyra_agent_task(text, integer) from public, anon, authenticated;
grant execute on function public.claim_next_veyra_agent_task(text, integer) to service_role;
