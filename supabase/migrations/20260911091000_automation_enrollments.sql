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

-- Versão booleana de `assert_automation_record_ownership` (que levanta
-- exceção e por isso não serve dentro de uma policy). `security definer` de
-- propósito: a pergunta é "este registro é DESTA organização?", que não pode
-- depender das regras de visibilidade por papel — um vendedor que não
-- enxerga o negócio de um colega mesmo assim está inscrevendo um registro
-- legítimo da própria organização.
--
-- Não é um oráculo sobre a outra organização: as policies só a chamam com
-- `p_organization_id` já restrito às organizações do próprio usuário, então a
-- resposta é sempre sobre algo que ele já pode ver.
create function public.automation_record_in_organization(
  p_record_type custom_field_entity, p_record_id uuid, p_organization_id uuid
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- A checagem de organização vem ANTES do `case` e fecha o oráculo: mesmo
  -- com o revoke de `anon`, o papel `authenticated` mantém EXECUTE (as
  -- policies precisam dele) e poderia chamar a função direto, por
  -- `POST /rest/v1/rpc/`, perguntando "a linha X pertence à organização Y?"
  -- sobre organização alheia. Com esta linha, a resposta sobre qualquer
  -- organização de que o usuário não participa é sempre `false`.
  --
  -- Não quebra nada: as policies só a chamam com `p_organization_id` já
  -- restrito às organizações do próprio usuário, e o motor roda com service
  -- role, que ignora RLS e portanto NUNCA avalia policy nenhuma.
  select p_organization_id in (select public.user_organization_ids())
  and case p_record_type
    when 'lead' then exists (select 1 from leads where id = p_record_id and organization_id = p_organization_id)
    when 'contact' then exists (select 1 from contacts where id = p_record_id and organization_id = p_organization_id)
    when 'company' then exists (select 1 from companies where id = p_record_id and organization_id = p_organization_id)
    when 'deal' then exists (select 1 from deals where id = p_record_id and organization_id = p_organization_id)
  end;
$$;

-- Mesmo bloco de revoke das demais `automation_*`. Sem ele o EXECUTE default
-- vale para PUBLIC — inclusive `anon` —, e como ela é `security definer` e
-- fica no schema exposto ao PostgREST, um `POST /rest/v1/rpc/` com a chave
-- anônima responderia `true/false` sobre uma linha de qualquer organização.
--
-- `authenticated` PRECISA manter o EXECUTE: a função é avaliada dentro das
-- policies de `automation_enrollments` e o privilégio é conferido contra o
-- papel que faz o insert — sem ele, o insert LEGÍTIMO do próprio usuário
-- morre com "permission denied for function" (verificado, não deduzido).
revoke all on function public.automation_record_in_organization(custom_field_entity, uuid, uuid) from public;
revoke all on function public.automation_record_in_organization(custom_field_entity, uuid, uuid) from anon;
grant execute on function public.automation_record_in_organization(custom_field_entity, uuid, uuid) to authenticated;
grant execute on function public.automation_record_in_organization(custom_field_entity, uuid, uuid) to service_role;

alter table automation_enrollments enable row level security;

create policy "automation_enrollments_select_org" on automation_enrollments
  for select using (organization_id in (select public.user_organization_ids()));
-- Conferir só `organization_id` não basta: `automation_id` e `record_id`
-- carregam a outra ponta do vínculo. Sem as duas linhas abaixo, um usuário da
-- organização A insere, por chamada direta à API, uma inscrição da A
-- apontando para automação ou registro da B — o motor recusa (checagens de
-- `advanceEnrollmentWithClient`), mas a linha atravessadora existe no banco.
-- `record_id` é polimórfico, sem FK que o barre, então a checagem é a função
-- acima.
create policy "automation_enrollments_insert_org" on automation_enrollments
  for insert with check (
    organization_id in (select public.user_organization_ids())
    and exists (
      select 1 from automations a where a.id = automation_id and a.organization_id = automation_enrollments.organization_id
    )
    and public.automation_record_in_organization(record_type, record_id, organization_id)
  );
-- O `with check` do update é a mesma barreira: sem ele, a linha nasce
-- legítima e depois é apontada para a automação ou o registro da outra
-- organização.
create policy "automation_enrollments_update_org" on automation_enrollments
  for update using (organization_id in (select public.user_organization_ids()))
  with check (
    organization_id in (select public.user_organization_ids())
    and exists (
      select 1 from automations a where a.id = automation_id and a.organization_id = automation_enrollments.organization_id
    )
    and public.automation_record_in_organization(record_type, record_id, organization_id)
  );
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
-- Índice por organização: a policy de select filtra por `organization_id`, e o
-- índice acima (que começa por `enrollment_id`) não serve para isso. Esta é a
-- tabela que mais cresce da fase — uma linha por passo executado de cada
-- inscrição —, então sem este índice toda leitura sob RLS vira seq scan.
create index automation_step_runs_organization_idx on automation_step_runs (organization_id, started_at desc);

alter table automation_step_runs enable row level security;

create policy "automation_step_runs_select_org" on automation_step_runs
  for select using (organization_id in (select public.user_organization_ids()));
-- `enrollment_id` amarrado à organização da própria linha. Sem isto, um
-- usuário da organização A insere, por chamada direta à API, uma linha de
-- histórico com `organization_id = A` apontando para uma inscrição da B —
-- escrevendo no histórico de execução de outra organização, que é
-- exatamente o que esta tabela existe para contar com fidelidade.
create policy "automation_step_runs_insert_org" on automation_step_runs
  for insert with check (
    organization_id in (select public.user_organization_ids())
    and exists (
      select 1 from automation_enrollments e
      where e.id = enrollment_id and e.organization_id = automation_step_runs.organization_id
    )
  );
create policy "automation_step_runs_update_org" on automation_step_runs
  for update using (organization_id in (select public.user_organization_ids()))
  with check (
    organization_id in (select public.user_organization_ids())
    and exists (
      select 1 from automation_enrollments e
      where e.id = enrollment_id and e.organization_id = automation_step_runs.organization_id
    )
  );
create policy "automation_step_runs_delete_org" on automation_step_runs
  for delete using (organization_id in (select public.user_organization_ids()));
