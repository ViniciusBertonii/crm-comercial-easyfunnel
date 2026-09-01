# Fase 6 (Automações) — Design

**Status:** aprovado para virar plano de implementação.
**Precede:** `docs/superpowers/plans/2026-09-01-fase6-automacoes.md` (a ser criado pela skill writing-plans).
**Fonte:** PROMPT_MESTRE seção 28 ("Automações": gatilho → condições → ações) e seção 29 ("Regras
de distribuição": round robin), com apoio das seções 39 (visibilidade por papel), 62 (configurações
→ Automações) e 63 (dados de demonstração).

## Objetivo

Substituir a página placeholder (`src/app/(app)/automations/page.tsx`) por um motor de automação
completo: construtor visual de fluxos (gatilho → condições ramificadas → ações) executado
assincronamente por uma fila processada em cron, com histórico de execução auditável e distribuição
round-robin de responsável como uma das ações. Como subproduto necessário da ação "criar alerta",
entrega também a central de notificações in-app (hoje um placeholder no sino do header).

## O nó da fase

Duas decisões dominam o design: **onde a lógica roda** (não pode ser 100% síncrona em Server
Action, porque o gatilho "negócio parado há N dias" não nasce de nenhuma ação de usuário — precisa
de um processo que observa o tempo passar) e **como manter o isolamento por RLS** quando quem
executa a automação não é um usuário logado (o processo de fila roda sem sessão). As duas seções de
arquitetura abaixo resolvem exatamente isso.

## Decisões fechadas no brainstorming

1. **Escopo da seção 29 (distribuição): só round-robin básico, como uma ação do motor.**
   "Alterar responsável" ganha um modo `round_robin` que roda por uma lista de membros. Os
   condicionamentos avançados da seção 29 (origem/região/produto) **ficam de fora desta fase** —
   registrados como débito para uma fase futura (a condição "origem" já existe no motor de
   condições, então distribuição condicionada por origem é hoje só compor um fluxo, mas uma
   página dedicada de "regras de distribuição" com região/produto fica pendente).
2. **Captura de eventos via `activity_log`, não N triggers novas.** As tabelas de negócio já gravam
   em `activity_log` (`created`, `stage_changed`, `tag_added`, `owner_changed`, `field_changed`,
   `task_completed`, …) através de triggers das fases 1-5. Uma única trigger nova
   `AFTER INSERT ON activity_log` traduz o evento em `automation_jobs`, em vez de instrumentar cada
   tabela de novo. "Negócio ganho"/"negócio perdido" são derivados de `stage_changed` inspecionando
   o `stage_type` da nova etapa — não são eventos próprios. "Negócio parado há N dias" não vem de
   `activity_log` (não é uma mudança, é ausência de mudança): o processador de fila varre `deals`
   comparando `stage_entered_at` contra o limite configurado em cada automação ativa.
3. **Execução assíncrona via fila (`automation_jobs`) processada por endpoint chamado por cron.**
   Nenhuma automação roda dentro da transação que disparou o evento. `POST /api/automations/tick`
   processa um lote de jobs pendentes; `pg_cron` + `pg_net` chamam esse endpoint a cada minuto com
   um header secreto. Cobre o gatilho time-based sem gambiarra e mantém a lógica de
   condições/ações em TypeScript testável pela suíte Vitest existente, em vez de pl/pgsql.
4. **Isolamento por RPC `SECURITY DEFINER`, não por checagem em código.** O endpoint de tick usa a
   chave `service_role` (sem sessão de usuário — não há um usuário "executando" a automação), mas
   nunca escreve direto nas tabelas de negócio. Toda ação do catálogo é uma função
   `SECURITY DEFINER` que recebe `p_organization_id` explícito e valida a posse de cada ID
   referenciado dentro da própria função — mesmo padrão de `move_deal_to_stage`, mas sem a checagem
   de `auth.uid()` (que seria sempre nulo no contexto do cron). Eventos e `activity_log` gerados por
   uma automação têm `actor_id = null` e `payload.source = 'automation'` +
   `payload.automation_id = <id>`.
5. **Grafo com ramificação verdadeira, armazenado como jsonb.** `automations.graph` guarda
   `{ nodes: [...], edges: [...] }` no formato serializado pelo React Flow. Três tipos de nó:
   `trigger` (único, fixo, sem entrada), `condition` (uma entrada, duas saídas rotuladas `true`/
   `false`), `action` (uma entrada, uma saída — encadeia). O grafo é um DAG: sem ciclos, todo nó
   alcançável a partir do trigger, toda saída de `condition` ligada ou explicitamente terminal.
   Validado no cliente (bloqueia "Salvar") **e** de novo no servidor (nunca confia só na UI).
6. **Contenção de cascata: profundidade limitada + dedup por execução.** Uma ação pode gerar um
   novo evento em `activity_log` que a trigger da decisão 2 reenfileira (ex.: ação "mover etapa"
   dispara o próprio gatilho "negócio mudou de etapa" de outra automação). Cada job carrega
   `depth` e `root_event_id`; jobs com `depth > 5` são descartados (`status = 'blocked_depth'`); um
   `(automation_id, record_id)` que já rodou dentro do mesmo `root_event_id` é descartado
   (`status = 'skipped_duplicate'`) antes de rodar de novo.
7. **Histórico de execução completo (`automation_runs`), com aba própria na UI.** Cada job
   processado grava o caminho percorrido no grafo e o resultado de cada ação
   (sucesso/erro/pulada + motivo). A automação também guarda `run_count`/`last_run_at`/`last_error`
   desnormalizado para exibir no cartão da lista sem juntar com o histórico.
8. **Central de notificações in-app completa (não só para automação).** Tabela `notifications`
   nova; o sino do header (hoje `Bell` com "Nenhuma notificação por enquanto") passa a listar de
   verdade com contador de não lidas e link "ver todas" para `/notifications`. Além da ação "criar
   alerta", dois emissores de sistema alimentam a mesma tabela: atribuição de responsável em
   lead/negócio (trigger) e tarefa vencendo hoje (o próprio tick de automação varre `tasks`).
9. **Erros não abortam o job inteiro; falhas repetidas do job geram alerta pro criador.** Uma ação
   que falha marca aquele nó como `failed` no histórico e pula os nós que dependem só dela — ramos
   irmãos independentes seguem. Um job que falha por inteiro (erro não tratado) volta pra
   `pending` com backoff, até 3 tentativas; na terceira falha vira `failed` permanente e cria uma
   notificação de sistema para quem criou a automação.

## Não-objetivos (fora de escopo desta fase)

- Distribuição condicionada por origem/região/produto como fluxo dedicado (seção 29 completa) — só
  o round-robin básico entra; o resto é débito.
- Editor de campos personalizados dentro do formulário de condição/ação — a condição referencia um
  campo customizado existente (criado nas fases 1-2), não cria um novo.
- Versionamento de automação (histórico de edições do grafo); edita in-place.
- Templates de automação prontos / marketplace de fluxos.
- Automações disparadas por mensagem recebida em conversa (mencionado como fora de escopo desde a
  Fase 5) — `tag_added`/`field_changed` cobrem parte disso indiretamente, mas "mensagem recebida"
  não é gatilho nesta fase.
- Notificação por e-mail/push — só in-app.
- Editor colaborativo em tempo real do grafo (dois usuários editando a mesma automação ao mesmo
  tempo) — último a salvar vence, sem lock nem merge.
- Retry configurável por automação — o backoff de 3 tentativas é fixo e global.

## Arquitetura

Segue o padrão das fases anteriores: Server Components carregam via RLS, lógica de escrita em
`src/server/*.ts` (puro, testável) + `*.actions.ts` (`'use server'`, só actions), retorno
`ActionResult<T>`, nunca `throw`. A novidade é o endpoint de tick (`src/app/api/automations/tick/
route.ts`), que não é uma Server Action — é chamado pelo cron, não pelo navegador.

### Migration — enums

```sql
create type automation_trigger_type as enum (
  'lead_created', 'deal_created', 'deal_stage_changed', 'deal_won', 'deal_lost',
  'tag_added', 'field_changed', 'task_completed', 'deal_idle'
);
create type automation_node_type as enum ('trigger', 'condition', 'action');
create type automation_job_status as enum ('pending', 'running', 'done', 'failed', 'blocked_depth', 'skipped_duplicate');
create type automation_run_status as enum ('success', 'error', 'blocked_depth', 'skipped_duplicate');
create type notification_type as enum ('automation_alert', 'automation_failed', 'task_due', 'assigned_to_record');
```

### Migration — `automations`

```sql
create table automations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  description text,
  trigger_type automation_trigger_type not null,
  trigger_config jsonb not null default '{}',   -- ex.: { "idle_days": 7 } ou { "field_key": "orcamento" }
  graph jsonb not null,                          -- { nodes: [...], edges: [...] }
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
```

RLS: as quatro políticas padrão `_select_org`/`_insert_org`/`_update_org`/`_delete_org` (mesmo molde
usado em toda tabela de negócio do projeto — ver `conversations` na Fase 5 para o texto exato).

O `graph` é validado por uma função pura `validateAutomationGraph` (não uma constraint de banco —
o erro precisa ser legível em português no `ActionResult`, não uma `raise exception` genérica) antes
de qualquer `insert`/`update` na Server Action.

### Migration — `automation_jobs`

```sql
create table automation_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  automation_id uuid not null references automations(id) on delete cascade,
  record_type custom_field_entity not null,   -- reaproveita o enum de activity_log/custom_field_definitions
  record_id uuid not null,
  trigger_payload jsonb not null default '{}',  -- contexto do evento (ex.: stage antiga/nova)
  depth integer not null default 0,
  root_event_id uuid not null,        -- mesmo id em toda a cascata; raiz = gen_random_uuid() novo
  status automation_job_status not null default 'pending',
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index automation_jobs_pending_idx on automation_jobs (run_after) where status = 'pending';
create index automation_jobs_dedup_idx on automation_jobs (automation_id, record_id, root_event_id);
```

Sem RLS de usuário final — só o `service_role` (tick) e triggers `SECURITY DEFINER` tocam esta
tabela; não há UI que liste jobs brutos.

### Migration — `automation_runs`

```sql
create table automation_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  automation_id uuid not null references automations(id) on delete cascade,
  job_id uuid references automation_jobs(id) on delete set null,
  record_type custom_field_entity not null,
  record_id uuid not null,
  root_event_id uuid not null,
  status automation_run_status not null,
  path jsonb not null default '[]',   -- [{ node_id, node_type, result: 'success'|'error'|'skipped', detail }]
  error text,
  created_at timestamptz not null default now()
);

create index automation_runs_automation_id_idx on automation_runs (automation_id, created_at desc);
```

RLS: `_select_org` (leitura pela aba "Histórico"); sem `insert`/`update`/`delete` de usuário —
só o `service_role` grava.

### Migration — `automation_round_robin_state`

```sql
create table automation_round_robin_state (
  automation_id uuid not null references automations(id) on delete cascade,
  node_id text not null,
  last_assigned_index integer not null default -1,
  primary key (automation_id, node_id)
);
```

Sem RLS de usuário; só a RPC `automation_reassign` lê/escreve, com `select ... for update` pra
avançar o ponteiro atomicamente sob concorrência (dois jobs da mesma automação processados quase
juntos não podem atribuir o mesmo próximo membro duas vezes).

### Migration — `notifications`

```sql
create table notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  recipient_id uuid not null references profiles(id),
  type notification_type not null,
  title text not null,
  body text,
  link_record_type custom_field_entity,
  link_record_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_recipient_unread_idx on notifications (recipient_id, is_read, created_at desc);
```

RLS própria (não é o padrão `_org` de toda a organização — cada usuário só vê as suas):

```sql
create policy "notifications_select_own" on notifications
  for select using (recipient_id = auth.uid());
create policy "notifications_update_own" on notifications
  for update using (recipient_id = auth.uid());
```

Sem policy de `insert`/`delete` direta — toda escrita é via RPC `SECURITY DEFINER`
(`automation_create_alert` e os dois triggers de sistema descritos abaixo), mesmo princípio de
`organizations`/`invitations` já documentado no CLAUDE.md.

### Trigger — `activity_log` → `automation_jobs`

```sql
create function public.enqueue_automation_jobs_from_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  matched automations;
  derived_trigger automation_trigger_type;
  automation_context jsonb;
  cascade_root uuid;
  cascade_depth integer;
begin
  -- deriva o tipo de gatilho a partir do event_type + payload, incluindo won/lost
  derived_trigger := case
    when new.record_type = 'lead' and new.event_type = 'created' then 'lead_created'
    when new.record_type = 'deal' and new.event_type = 'created' then 'deal_created'
    when new.record_type = 'deal' and new.event_type = 'stage_changed'
      and new.payload->>'new_stage_type' = 'won' then 'deal_won'
    when new.record_type = 'deal' and new.event_type = 'stage_changed'
      and new.payload->>'new_stage_type' = 'lost' then 'deal_lost'
    when new.record_type = 'deal' and new.event_type = 'stage_changed' then 'deal_stage_changed'
    when new.event_type = 'tag_added' then 'tag_added'
    when new.event_type = 'field_changed' then 'field_changed'
    when new.event_type = 'task_completed' then 'task_completed'
    else null
  end;

  if derived_trigger is null then
    return new;
  end if;

  -- Se a mudança que gerou este activity_log veio de uma ação de automação (Task 10-13 do plano
  -- marcam isso via set_config antes de escrever), propaga a árvore de cascata; senão é uma raiz
  -- nova (evento causado por um usuário).
  automation_context := nullif(current_setting('automation.context', true), '')::jsonb;
  if automation_context is not null then
    cascade_root := (automation_context->>'root_event_id')::uuid;
    cascade_depth := (automation_context->>'depth')::integer + 1;
  else
    cascade_root := gen_random_uuid();
    cascade_depth := 0;
  end if;

  for matched in
    select * from automations
    where organization_id = new.organization_id
      and trigger_type = derived_trigger
      and is_active
      and (trigger_config->>'record_type' is null or trigger_config->>'record_type' = new.record_type::text)
  loop
    insert into automation_jobs (organization_id, automation_id, record_type, record_id, trigger_payload, depth, root_event_id)
    values (new.organization_id, matched.id, new.record_type, new.record_id, new.payload, cascade_depth, cascade_root);
  end loop;

  return new;
end;
$$;

create trigger activity_log_enqueue_automation_jobs
  after insert on activity_log
  for each row execute function public.enqueue_automation_jobs_from_activity();
```

`stage_changed` precisa carregar `new_stage_type` no `payload` — pequeno ajuste no trigger de
`activity_log` de negócios já existente (fase 2) pra incluir esse campo; sem isso `deal_won`/
`deal_lost` não têm como ser derivados.

### Cascata: eventos gerados por ação de automação

As 5 RPCs de ação que correspondem a um evento do catálogo (`automation_move_stage`,
`automation_add_tag`, `automation_remove_tag`, `automation_update_field`, `automation_create_deal`)
mudam a tabela de negócio normalmente — e é a trigger de log **já existente** daquela tabela (ex.:
`log_deal_activity`) que grava a linha em `activity_log`, exatamente como faria para uma mudança
feita por um usuário. Não duplicamos essa escrita nem reescrevemos as 5 funções de log de fases
anteriores para conhecer o conceito de automação.

Para propagar `root_event_id`/`depth` sem tocar nelas, essas RPCs recebem `p_root_event_id`/
`p_depth` (o job atual sabe os dois) e, antes de mudar a linha, chamam
`perform set_config('automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true)`
— uma variável de sessão do Postgres, escopada à transação da chamada RPC (`is_local = true`, some
sozinha ao final). A trigger de enfileiramento (seção anterior) lê
`current_setting('automation.context', true)`: se presente, propaga `root_event_id`/`depth + 1`; se
ausente (evento originado por um usuário), gera uma raiz nova com `depth = 0`. Nenhum `payload` de
`activity_log` precisa carregar metadado de automação.

### RPCs de ação (`SECURITY DEFINER`, chamadas pelo tick com `service_role`)

Todas seguem a mesma forma — recebem `p_organization_id` + `p_automation_id` (para o log) + os IDs
do alvo, validam posse (o registro referenciado pertence a `p_organization_id`) antes de escrever,
e devolvem o resultado ou levantam exceção com mensagem em português (capturada pelo tick e gravada
como `status = 'error'` naquele nó, sem derrubar o job):

- `automation_create_task(p_organization_id, p_automation_id, p_record_type, p_record_id, p_title, p_type, p_due_in_days, p_assignee_id)`
- `automation_reassign(p_organization_id, p_automation_id, p_node_id, p_record_type, p_record_id, p_mode, p_user_id, p_member_ids)`
  — `p_mode = 'fixed'` usa `p_user_id`; `p_mode = 'round_robin'` usa `p_member_ids` +
  `automation_round_robin_state` (avança `last_assigned_index`, faz `mod` no tamanho da lista).
- `automation_move_stage(p_organization_id, p_automation_id, p_deal_id, p_stage_id, p_loss_reason_id default null)`
  — variante de `move_deal_to_stage` sem checagem de `auth.uid()`; se a etapa alvo é `lost` e
  `p_loss_reason_id` é nulo, levanta exceção (o `loss_reason_id` fixo é obrigatório na configuração
  da ação quando o alvo é uma etapa de perda — validado também no editor).
- `automation_add_tag(p_organization_id, p_automation_id, p_record_type, p_record_id, p_tag_id)` /
  `automation_remove_tag(...)` — resolve pra `lead_tags`/`contact_tags`/`company_tags`/`deal_tags`
  conforme `p_record_type`.
- `automation_update_field(p_organization_id, p_automation_id, p_record_type, p_record_id, p_field_key, p_value)`
  — `p_field_key` prefixado `custom:<definition_id>` grava em `custom_field_values`; qualquer outro
  valor é rejeitado nesta fase (não escreve em colunas padrão como `owner_id`/`status` por essa via
  — isso é a ação "alterar responsável"/específica).
- `automation_create_deal(p_organization_id, p_automation_id, p_lead_id, p_title, p_pipeline_id, p_stage_id)`
  — só aplicável quando o lead já foi convertido (`leads.converted_contact_id` não nulo); caso
  contrário levanta exceção "Lead ainda não convertido em contato", registrada como `error` no
  histórico (não trava o resto do fluxo).
- `automation_log_activity(p_organization_id, p_automation_id, p_record_type, p_record_id, p_activity_type, p_result, p_observations)`
- `automation_create_alert(p_organization_id, p_automation_id, p_recipient_id, p_title, p_body, p_record_type, p_record_id)`
  — insere em `notifications` com `type = 'automation_alert'`.

### Trigger — `deal_idle` (varredura, não evento)

O tick, antes de puxar jobs pendentes, roda:

```sql
insert into automation_jobs (organization_id, automation_id, record_type, record_id, root_event_id)
select d.organization_id, a.id, 'deal', d.id, gen_random_uuid()
from automations a
join deals d on d.organization_id = a.organization_id
where a.is_active and a.trigger_type = 'deal_idle'
  and now() - d.stage_entered_at > (a.trigger_config->>'idle_days')::int * interval '1 day'
  and not exists (
    select 1 from automation_jobs j
    where j.automation_id = a.id and j.record_id = d.id
      and j.trigger_payload->>'stage_entered_at' = to_jsonb(d.stage_entered_at)::text
  );
```

(idempotência: um job por `(automação, negócio, stage_entered_at)` — se o negócio mudar de etapa de
novo, `stage_entered_at` muda e um novo job pode ser enfileirado depois de outro período parado.)

### Trigger — notificações de sistema

- `notify_assigned_to_record`: `AFTER UPDATE ON deals/leads` `WHEN (new.owner_id is distinct from old.owner_id and new.owner_id is not null)`, insere `notifications` (`type = 'assigned_to_record'`) pro novo responsável — pulado quando `new.owner_id = auth.uid()` (não notifica quem atribuiu a si mesmo).
- **Tarefa vencendo hoje:** não é trigger — o tick, no mesmo ciclo, varre `tasks` com
  `due_date = current_date` e `status <> 'completed'`, gera `notifications` (`type = 'task_due'`)
  idempotente por `(task_id, due_date)` (checagem `not exists` antes do insert, mesmo padrão do
  `deal_idle`).

### `POST /api/automations/tick`

Handler de rota (`src/app/api/automations/tick/route.ts`), não Server Action — chamado por
`pg_cron`/`pg_net` com header `x-automation-secret` comparado a `process.env.AUTOMATION_CRON_SECRET`
(401 se não bater). Lógica pura e testável em `src/server/automation-engine.ts`
(`processAutomationTickWithClient(supabase, { batchSize })`), o `route.ts` só resolve o cliente
`service_role` e chama essa função:

1. Enfileira `deal_idle` (SQL acima) e `task_due`/`assigned_to_record` (parte de notificações).
2. Seleciona até `batchSize` (50) jobs `pending` com `run_after <= now()`, marca `running`.
3. Para cada job: se `depth > 5` → `blocked_depth` + grava `automation_runs`; se já existe
   `automation_runs` com mesma `(automation_id, record_id, root_event_id)` e `status = 'success'` →
   `skipped_duplicate`; senão carrega a automação e o registro, percorre o grafo
   (`src/lib/automation-graph.ts#walkGraph`), chama as RPCs de ação em sequência, grava o `path` em
   `automation_runs`, atualiza `run_count`/`last_run_at`/`last_error` na automação.
4. Job com erro não tratado (exceção fora do controle de uma ação individual): incrementa
   `attempts`; se `< 3`, volta a `pending` com `run_after = now() + interval '2 minutes'`; se
   `= 3`, vira `failed` e chama `automation_create_alert` (marcador `type = 'automation_failed'`)
   pro `created_by` da automação.

## Camada de servidor

### `src/lib/automation-graph.ts` (puro, sem Supabase)

- `validateAutomationGraph(graph)`: DAG (sem ciclo via DFS), exatamente 1 nó `trigger`, todo nó
  alcançável a partir dele, nós `condition` com handles `true`/`false` ligados ou marcados
  `data.terminalOnFalse`/`data.terminalOnTrue`. Devolve `{ valid: true } | { valid: false, errors: string[] }`
  (mensagens em português).
- `evaluateCondition(condition, record)`: aplica `{ field, operator, value }` contra o registro
  carregado (`equals`, `not_equals`, `gt`, `lt`, `gte`, `lte`, `between`, `contains` (tags),
  `is_empty`, `is_not_empty`). `field` usa notação `record.<coluna>` para colunas padrão e
  `custom:<definition_id>` para campo personalizado.
- `walkGraph(graph, { evaluate })`: gerador que percorre do trigger, decide `true`/`false` em cada
  `condition` via `evaluate`, devolve a sequência ordenada de nós `action` a executar (com metadado
  de qual branch cada um veio de, pra gravar em `path`).

### `src/lib/notifications.ts` (puro)

- `NOTIFICATION_LABELS`, `unreadCount(list)`, `groupByDay` (mesmo padrão de `task-buckets.ts`).

### `src/server/automations.ts` + `.actions.ts`

- `createAutomationWithClient` / `updateAutomationWithClient` — valida `validateAutomationGraph`
  antes de persistir; devolve mensagem de erro em português por nó inválido se falhar.
- `toggleAutomationActiveWithClient`
- `deleteAutomationWithClient`
- `listAutomationsForOrgWithClient` / `getAutomationWithClient`
- `listAutomationRunsWithClient({ automationId, limit })`

### `src/server/automation-engine.ts`

- `processAutomationTickWithClient(supabase, { batchSize })` — a função descrita na seção do tick
  acima; único ponto que chama as RPCs `automation_*`. Testável chamando direto (sem HTTP), como o
  restante do padrão de Server Action do projeto.

### `src/server/notifications.ts` + `.actions.ts`

- `listNotificationsForUserWithClient({ limit, onlyUnread })`
- `markNotificationReadWithClient(id)` / `markAllNotificationsReadWithClient()`

## Rotas e componentes

- `src/app/(app)/automations/page.tsx` (Server) — lista de automações como cartões: nome, resumo
  legível do gatilho (`"Quando negócio muda de etapa"`), toggle ativo/inativo
  (`toggleAutomationActive`), `run_count`/`last_run_at`/`last_error`, botão "Nova automação"
  (abre um seletor "Quando…" antes de entrar no canvas).
- `src/app/(app)/automations/[id]/page.tsx` (Server) — carrega a automação; renderiza
  `<AutomationEditor>` (canvas) e `<AutomationHistoryTab>` em abas.
- `src/components/automations/`:
  - `automation-editor.tsx` (Client, `@xyflow/react`) — canvas em tela cheia, paleta lateral
    (`condition`/`action`), nó de trigger fixo. Handles `true`/`false` rotulados e coloridos
    (verde/cinza, tokens do design system).
  - `node-config-sheet.tsx` (Client) — `Sheet` do shadcn (mesmo padrão do
    `<ConversationSidePanel>` da Fase 5) com o formulário do nó selecionado.
  - `automation-card.tsx`, `automation-history-tab.tsx` (tabela: registro afetado, caminho,
    status por ação — texto/tabela, sem gráfico).
  - `trigger-picker-dialog.tsx` — passo inicial de criação: escolhe `trigger_type` +
    `trigger_config` antes de abrir o canvas.
- `src/app/(app)/notifications/page.tsx` (Server) — lista paginada com filtro lida/não lida.
- `src/components/layout/header.tsx` — popover do `Bell` passa a listar as últimas 10 não lidas +
  badge de contagem + link "ver todas" → `/notifications`.
- `src/app/api/automations/tick/route.ts` — handler de rota, sem UI.

## Command palette

`command-palette.tsx` ganha "Nova automação" e "Ir para Automações"/"Ir para Notificações", mesmo
padrão incremental da Fase 5.

## Seed

- 2-3 automações demo cobrindo o catálogo, pelo menos uma com ramificação real:
  1. "Lead novo → criar tarefa de contato (vencimento em 1 dia) + criar alerta pro responsável".
  2. "Negócio parado 7 dias → condição (valor > 5000 ? alterar responsável round-robin entre
     gestores : adicionar tag 'reativar')" — usa os dois branches do `condition`.
  3. "Negócio ganho → criar tarefa de onboarding + registrar atividade".
- `automation_runs` com algumas execuções simuladas (inseridas direto pelo seed, não rodando o tick
  de verdade) pra a aba "Histórico" não nascer vazia.
- Algumas `notifications` de exemplo (lidas e não lidas) pro sino não nascer vazio.

## Testes

**Unit — `src/lib/automation-graph.ts`:** DAG válido/inválido (ciclo, nó órfão, `condition` com
saída solta), `evaluateCondition` para cada operador, `walkGraph` percorrendo os dois branches de um
`condition` e produzindo a sequência certa de ações.

**Unit — `src/lib/notifications.ts`:** `unreadCount`, agrupamento.

**Integração — 2 usuários reais, 2 organizações reais, Supabase na nuvem real** (clientes com
`persistSession: false` etc., mesmo padrão de todas as fases anteriores):

- **cross-org:** `automations`/`automation_runs`/`notifications` de A nunca legíveis/escreveis por
  B, nem via UI nem via chamada direta ao PostgREST.
- **RPCs de ação validam posse:** chamar `automation_move_stage`/`automation_add_tag`/etc. com
  `p_organization_id` de A mas `p_deal_id`/`p_tag_id` de B falha.
- **cascata:** uma automação cuja ação dispara o próprio gatilho de outra automação (ex.: A move
  etapa → B reage a "mudou de etapa") executa; uma automação configurada pra reagir ao próprio
  efeito (loop A → A) para em `depth > 5`, sem travar o tick.
- **dedup:** dois jobs do mesmo `(automation_id, record_id, root_event_id)` — o segundo é
  `skipped_duplicate`.
- **round-robin:** 3 chamadas sucessivas de `automation_reassign` em modo `round_robin` com 3
  membros distribuem 1 pra cada, na ordem, e ciclam de volta na 4ª; concorrência (`for update`) não
  perde nem repete atribuição.
- **`deal_idle`:** negócio parado há mais que o limite gera exatamente 1 job; rodar o tick de novo
  sem o negócio mudar de etapa não duplica.
- **`activity_log` → `automation_jobs`:** inserir um evento `stage_changed` com `payload
  ->> 'new_stage_type' = 'won'` enfileira job pra automação `deal_won`, não pra `deal_stage_changed`.
- **notificações:** `automation_create_alert` cria notificação só pro destinatário certo;
  `assigned_to_record` dispara ao mudar `owner_id` de um negócio, não dispara quando o novo
  responsável é o próprio ator da mudança.
- **`/api/automations/tick`:** 401 sem o header secreto certo; processa um job de ponta a ponta
  (gatilho → condição → ação) contra o Supabase real, chamando `processAutomationTickWithClient`
  diretamente (sem servidor HTTP local).

**Build:** `npm run build` e `tsc --noEmit` limpos ao final.

## Riscos e decisões já tomadas para eliminá-los

- **Cron de 1 minuto pode não escalar** se o volume de eventos crescer muito — aceito para esta
  fase (é a cadência mínima do `pg_cron`); `batchSize` limitado evita estourar timeout de function.
- **`automation_create_deal` a partir de um lead não convertido** é um caso legítimo de erro de
  configuração do usuário (fluxo mal montado), não um bug — a ação falha com mensagem clara no
  histórico em vez de silenciosamente não fazer nada.
- **Cascata pode gerar histórico volumoso** (`automation_runs` cresce rápido em orgs com fluxos
  encadeados) — sem paginação/retenção nesta fase; débito igual ao "inbox sem paginação" aceito na
  Fase 5, mesma categoria de problema, resolvido quando o volume real aparecer.
- **`notifications` sem push/e-mail:** um alerta só é visto se o usuário abrir o CRM; aceito, é o
  que a seção 28 pede ("criar alerta", não "notificar por e-mail").
- **`automation_move_stage` para etapa `lost` exige `loss_reason_id` fixo na configuração da
  ação** — diferente do fluxo manual (que pede o motivo no momento), porque não há usuário pra
  perguntar; validado tanto no editor (bloqueia salvar ação mal configurada) quanto na RPC.
