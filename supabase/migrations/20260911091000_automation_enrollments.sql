-- Estado de execução do motor de automações no formato novo (Fase 9.1): uma
-- linha por registro inscrito numa automação, sabendo em que passo está e
-- quando deve ser retomado. Até aqui o motor rodava o fluxo inteiro de uma
-- vez; a partir daqui ele pode parar numa espera (`waiting`) e retomar depois
-- via `resume_at`, o que exige este estado próprio por execução.
create type automation_enrollment_status as enum ('active', 'waiting', 'completed', 'failed', 'cancelled');

create table automation_enrollments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  automation_id uuid not null references automations(id) on delete cascade,
  record_type custom_field_entity not null,
  record_id uuid not null,
  status automation_enrollment_status not null default 'active',
  current_step_id text,
  current_path jsonb not null default '[]'::jsonb,
  resume_at timestamptz,
  -- Lease do tick: quando não é nulo, uma passada do tick pegou esta inscrição
  -- e está avançando-a. É lease (com expiração) e não um status `running`
  -- permanente de propósito: um processo que morra no meio deixaria a
  -- inscrição presa para sempre: assim ela volta sozinha quando o lease vence.
  claimed_at timestamptz,
  wait_kind text,
  wait_payload jsonb not null default '{}'::jsonb,
  root_event_id uuid not null,
  depth integer not null default 0,
  last_error text,
  failed_step_id text,
  exit_reason text,
  trigger_payload jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Índice parcial: é o que o tick consulta a cada minuto. Sem o `where`, ele
-- carregaria também as inscrições já encerradas, que só crescem.
create index automation_enrollments_resume_idx
  on automation_enrollments (resume_at)
  where status = 'waiting';

-- Índice do CLAIM do tick, que é outra consulta: ele filtra
-- `status in ('active','waiting')` mais `resume_at` mais `claimed_at`. O
-- índice acima é parcial `where status = 'waiting'` e não serve — sem este, o
-- planner varre a tabela inteira uma vez por minuto, incluindo as inscrições
-- já encerradas, que só crescem.
create index automation_enrollments_claim_idx
  on automation_enrollments (resume_at, claimed_at)
  where status in ('active', 'waiting');

-- Como um evento (mensagem recebida, clique) acha quem ele destrava — usado a
-- partir da Fase 9.4, criado agora para não exigir migration depois.
create index automation_enrollments_wait_idx
  on automation_enrollments (wait_kind, record_id)
  where status = 'waiting';

create index automation_enrollments_automation_idx
  on automation_enrollments (automation_id, status);

-- Implementa `max_active_per_record` no banco, não só em código: duas rodadas
-- concorrentes do tick não conseguem inscrever o mesmo registro duas vezes.
create unique index automation_enrollments_ativo_unico_idx
  on automation_enrollments (automation_id, record_id)
  where status in ('active', 'waiting');

alter table automation_enrollments enable row level security;

create policy "automation_enrollments_select_org" on automation_enrollments
  for select using (organization_id in (select public.user_organization_ids()));
create policy "automation_enrollments_insert_org" on automation_enrollments
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "automation_enrollments_update_org" on automation_enrollments
  for update using (organization_id in (select public.user_organization_ids()));
create policy "automation_enrollments_delete_org" on automation_enrollments
  for delete using (organization_id in (select public.user_organization_ids()));

-- Histórico por passo de cada inscrição: responde "por que este contato parou
-- aqui?", pergunta que hoje não tem resposta porque o motor não guarda estado
-- intermediário.
create table automation_step_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  enrollment_id uuid not null references automation_enrollments(id) on delete cascade,
  step_id text not null,
  step_type text not null,
  status text not null,
  error text,
  -- Diagnóstico de passo que NÃO falhou (ex.: qual caminho do se/então foi
  -- tomado). Separado de `error` de propósito: com os dois na mesma coluna,
  -- um `where error is not null` passa a devolver roteamento normal como se
  -- fosse falha.
  detail text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index automation_step_runs_enrollment_idx on automation_step_runs (enrollment_id, started_at desc);

alter table automation_step_runs enable row level security;

create policy "automation_step_runs_select_org" on automation_step_runs
  for select using (organization_id in (select public.user_organization_ids()));
create policy "automation_step_runs_insert_org" on automation_step_runs
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "automation_step_runs_update_org" on automation_step_runs
  for update using (organization_id in (select public.user_organization_ids()));
create policy "automation_step_runs_delete_org" on automation_step_runs
  for delete using (organization_id in (select public.user_organization_ids()));
