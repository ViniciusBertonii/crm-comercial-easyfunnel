create type automation_trigger_type as enum (
  'lead_created', 'deal_created', 'deal_stage_changed', 'deal_won', 'deal_lost',
  'tag_added', 'field_changed', 'task_completed', 'deal_idle'
);
create type automation_job_status as enum ('pending', 'running', 'done', 'failed', 'blocked_depth', 'skipped_duplicate');
create type automation_run_status as enum ('success', 'error', 'blocked_depth', 'skipped_duplicate');
create type notification_type as enum ('automation_alert', 'automation_failed', 'task_due', 'assigned_to_record');

create table automations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  description text,
  trigger_type automation_trigger_type not null,
  trigger_config jsonb not null default '{}',
  graph jsonb not null,
  is_active boolean not null default true,
  run_count integer not null default 0,
  last_run_at timestamptz,
  last_error text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index automations_organization_id_idx on automations (organization_id);
create index automations_trigger_type_idx on automations (organization_id, trigger_type) where is_active;

alter table automations enable row level security;

create policy "automations_select_org" on automations
  for select using (organization_id in (select public.user_organization_ids()));
create policy "automations_insert_org" on automations
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "automations_update_org" on automations
  for update using (organization_id in (select public.user_organization_ids()));
create policy "automations_delete_org" on automations
  for delete using (organization_id in (select public.user_organization_ids()));
