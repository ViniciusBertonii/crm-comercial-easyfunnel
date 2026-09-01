create table automation_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  automation_id uuid not null references automations(id) on delete cascade,
  record_type custom_field_entity not null,
  record_id uuid not null,
  trigger_payload jsonb not null default '{}',
  depth integer not null default 0,
  root_event_id uuid not null,
  status automation_job_status not null default 'pending',
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index automation_jobs_pending_idx on automation_jobs (run_after) where status = 'pending';
create index automation_jobs_dedup_idx on automation_jobs (automation_id, record_id, root_event_id);

-- Sem policy alguma: RLS habilitada e zero policies bloqueia todo acesso de qualquer role que não
-- seja service_role (que ignora RLS por definição do Postgres/Supabase). Só o tick (service_role) e
-- as triggers SECURITY DEFINER tocam esta tabela — não há UI de usuário final sobre jobs brutos.
alter table automation_jobs enable row level security;

create table automation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  automation_id uuid not null references automations(id) on delete cascade,
  job_id uuid references automation_jobs(id) on delete set null,
  record_type custom_field_entity not null,
  record_id uuid not null,
  root_event_id uuid not null,
  status automation_run_status not null,
  path jsonb not null default '[]',
  error text,
  created_at timestamptz not null default now()
);

create index automation_runs_automation_id_idx on automation_runs (automation_id, created_at desc);

alter table automation_runs enable row level security;

-- Só leitura pela aba "Histórico"; escrita é sempre via service_role no tick, nunca pelo usuário.
create policy "automation_runs_select_org" on automation_runs
  for select using (organization_id in (select public.user_organization_ids()));

create table automation_round_robin_state (
  automation_id uuid not null references automations(id) on delete cascade,
  node_id text not null,
  last_assigned_index integer not null default -1,
  primary key (automation_id, node_id)
);

-- Mesmo princípio de automation_jobs: só a RPC automation_reassign (SECURITY DEFINER, Task 10) lê
-- e escreve aqui.
alter table automation_round_robin_state enable row level security;
