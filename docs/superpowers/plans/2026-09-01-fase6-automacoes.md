# Fase 6 (Automações) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir a página placeholder de Automações por um motor de automação completo: construtor visual de fluxos (gatilho → condições ramificadas → ações) executado assincronamente por uma fila processada em cron, com histórico de execução auditável, distribuição round-robin de responsável, e a central de notificações in-app que a ação "criar alerta" precisa.

**Architecture:** Eventos de domínio (já gravados em `activity_log` pelas fases 1-5) são traduzidos por uma trigger em jobs (`automation_jobs`); um endpoint (`POST /api/automations/tick`), chamado por `pg_cron`, processa o lote pendente em TypeScript (`src/server/automation-engine.ts`) — percorre o grafo da automação (`src/lib/automation-graph.ts`, puro/testável), executa cada ação via RPC `SECURITY DEFINER` (isolamento por banco, não por código de aplicação — mesma doutrina do projeto), e grava o resultado em `automation_runs`. O editor visual usa `@xyflow/react`. A ação "criar alerta" e dois emissores de sistema alimentam `notifications`, que o sino do header passa a listar de verdade.

**Tech Stack:** Next.js 16.3.3 (App Router) · React 19.2.8 · TypeScript · Tailwind v4 · shadcn/ui (Radix) · `@xyflow/react` (novo) · Supabase (Postgres na nuvem, ref `gdcfkwbuturwrxqbrmee`) · Vitest (jsdom) · lucide-react 1.37.

**Spec:** `docs/superpowers/specs/2026-09-01-fase6-automacoes-design.md` — leia junto com este plano.

## Global Constraints

- **Server Actions nunca lançam.** Toda action retorna `ActionResult<T>` = `{ ok: true; data: T }` | `{ ok: false; message: string }` (`src/server/action-result.ts`). O componente verifica `result.ok`, nunca `try/catch` em volta.
- **`'use server'` não divide arquivo com outras exportações.** Padrão: `nome.ts` (funções puras `*WithClient(supabase, ...)`, sem `'use server'`) + `nome.actions.ts` (`'use server'` no topo, só actions async).
- **Isolamento multi-tenant é só RLS + triggers, nunca checagem em código de aplicação.** Toda tabela de negócio carrega `organization_id`. Um usuário da org A nunca lê/lista/modifica linha da org B em nenhuma tabela, mesmo via chamada direta ao PostgREST. **As RPCs `automation_*` desta fase são a única exceção estrutural aceita**: são chamadas por um processo sem sessão de usuário (o tick), então validam posse explicitamente por código pl/pgsql dentro da própria função `SECURITY DEFINER` — isso não é "checagem em código de aplicação", é o mesmo princípio de `move_deal_to_stage`/`create_organization`, só que sem a checagem adicional de `auth.uid()` (que seria sempre nulo nesse contexto).
- **Teste de isolamento cross-org:** sempre com dois usuários reais em duas organizações reais, sempre contra o Supabase da nuvem real. Cada cliente Supabase construído com `{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }`. Para as RPCs `automation_*`, o "cross-org" testado é: a RPC chamada com `p_organization_id` de A mas um ID (deal/tag/etc.) de B falha.
- **Fuso horário:** `process.env.TZ = 'America/Sao_Paulo'` já fixado em `next.config.ts`. Qualquer cálculo de "hoje" (ex.: `deal_idle`, `task_due`) usa `current_date`/`now()` do lado do Postgres (que já roda no fuso do projeto Supabase, UTC — comparações de `date`/`timestamptz` não dependem do TZ do processo Node) ou helpers de `src/lib/dates.ts` do lado do TypeScript.
- **Design system:** tokens de `src/app/globals.css` (`@theme inline`) — `bg-accent`, `text-accent`, `hover:bg-accent-hover`, `text-danger-600`, cinzas `gray-*`, mais um par verde/cinza para os handles `true`/`false` do editor (`text-emerald-600`/`bg-emerald-50` e `text-gray-500`/`bg-gray-100`, já disponíveis como utilitários padrão do Tailwind — não é um token novo do tema). Manrope + JetBrains Mono. shadcn/ui base Radix.
- **Enum `membership_role`:** `'admin' | 'gestor' | 'vendedor' | 'sdr' | 'visualizador'`.
- **Enum `custom_field_entity`:** `'lead' | 'contact' | 'company' | 'deal'` — reaproveitado nesta fase como o tipo de `record_type` em `automation_jobs`, `automation_runs` e `link_record_type` de `notifications`, em vez de introduzir um enum redundante.
- **Migrations:** fonte da verdade em `supabase/migrations/`. Aplicar via `mcp__supabase__apply_migration` (name = nome do arquivo sem extensão, query = conteúdo do arquivo) **ou** `npx supabase db push`. Depois de aplicar, sempre regenerar tipos: `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`.
- **Rodar um teste isolado:** `npx vitest run tests/caminho/arquivo.test.ts`. Suíte completa: `npm run test`. Build: `npm run build`. Types: `npx tsc --noEmit`.
- **Nunca disparar `npm run build`/`npm run test` em background** (lição da Fase 5 — trava esperando notificação que não volta). Rodar sempre em primeiro plano, com timeout generoso.
- **Commits frequentes:** um commit por task, direto na `master` (sem worktree, sem remoto). Mensagens em português. Terminar com:
  `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`
- **Cliente admin/service-role já existe:** `createAdminClient()` em `src/lib/supabase/admin.ts` (usa `SUPABASE_SERVICE_ROLE_KEY`, já usado por `src/server/invitations.ts`) — é o cliente que o endpoint de tick usa, não recriar.

---

## Estrutura de arquivos

**Migrations (Create), nesta ordem:**
- `supabase/migrations/20260901010000_automations.sql` — enums `automation_trigger_type`, `automation_job_status`, `automation_run_status`, `notification_type` (sem enum de tipo de nó no banco — os nós do grafo vivem inteiramente no `graph` jsonb, tipados só do lado TypeScript pela Task 4); tabela `automations` + RLS.
- `supabase/migrations/20260901010100_automation_jobs_and_runs.sql` — `automation_jobs`, `automation_runs`, `automation_round_robin_state`.
- `supabase/migrations/20260901010200_notifications.sql` — tabela `notifications` + RLS própria (por destinatário, não por org).
- `supabase/migrations/20260901010300_deal_stage_changed_new_stage_type.sql` — patch no trigger de `activity_log` de negócios (Fase 2) para incluir `new_stage_type` no `payload` de `stage_changed`.
- `supabase/migrations/20260901010400_enqueue_automation_jobs.sql` — trigger `activity_log_enqueue_automation_jobs`.
- `supabase/migrations/20260901010500_automation_ownership_and_create_task.sql` — `assert_automation_record_ownership` + RPC `automation_create_task`.
- `supabase/migrations/20260901010600_automation_reassign.sql` — RPC `automation_reassign` (fixo + round-robin).
- `supabase/migrations/20260901010700_automation_move_stage.sql` — RPC `automation_move_stage`.
- `supabase/migrations/20260901010800_automation_tags.sql` — RPCs `automation_add_tag`/`automation_remove_tag`.
- `supabase/migrations/20260901010900_automation_update_field.sql` — RPC `automation_update_field`.
- `supabase/migrations/20260901011000_automation_create_deal.sql` — RPC `automation_create_deal`.
- `supabase/migrations/20260901011100_automation_log_activity.sql` — RPC `automation_log_activity`.
- `supabase/migrations/20260901011200_automation_create_alert.sql` — RPC `automation_create_alert`.
- `supabase/migrations/20260901011300_notify_assigned_to_record.sql` — trigger de notificação de sistema.
- `supabase/migrations/20260901011400_automation_cron.sql` — extensões `pg_cron`/`pg_net` + `cron.schedule`.

**Lógica pura (Create):**
- `src/lib/automation-graph.ts` — tipos do grafo, `validateAutomationGraph`, `evaluateCondition`, `walkGraph`.
- `src/lib/notifications.ts` — `NOTIFICATION_LABELS`, `unreadCount`.

**Servidor (Create):**
- `src/server/automation-engine.ts` — `enqueueDealIdleJobs`, `enqueueTaskDueNotifications`, `loadAutomationRecord`, `executeAction`, `processAutomationJob`, `processAutomationTickWithClient`.
- `src/server/automations.ts` + `src/server/automations.actions.ts` — CRUD de automação.
- `src/server/notifications.ts` + `src/server/notifications.actions.ts` — leitura/marcação de notificações.

**Rotas (Create/Modify):**
- `src/app/api/automations/tick/route.ts` (Create) — handler chamado pelo cron.
- `src/app/(app)/automations/page.tsx` (Modify — hoje é placeholder) — lista de automações.
- `src/app/(app)/automations/new/page.tsx` (Create) — passo inicial (escolher gatilho).
- `src/app/(app)/automations/[id]/page.tsx` (Create) — editor + histórico em abas.
- `src/app/(app)/notifications/page.tsx` (Create) — lista paginada.

**Componentes (Create) — `src/components/automations/`:**
- `trigger-picker-dialog.tsx`, `new-automation-client.tsx`, `node-config-dialog.tsx`, `automation-editor.tsx`, `automation-card.tsx`, `automation-history-tab.tsx`.

**Componentes (Modify):**
- `src/components/layout/header.tsx` — sino real.
- `src/components/layout/command-palette.tsx` — "Nova automação", "Ir para Automações", "Ir para Notificações".
- `src/components/empty-states/placeholder-page.tsx` — sem mudança de código, só deixa de ser usado por `/automations`.

**Seed (Modify):**
- `src/server/seed.ts` — negócios demo (a org de demonstração ainda não tinha nenhum — ver Task 32), `stage_type` correto nas etapas ganho/perdido, automações demo, `automation_runs` e `notifications` de exemplo.

**Testes (Create):**
- `tests/unit/automation-graph.test.ts`
- `tests/unit/notifications-lib.test.ts`
- `tests/integration/automations-schema.test.ts`
- `tests/integration/notifications-schema.test.ts`
- `tests/integration/deal-stage-changed-payload.test.ts`
- `tests/integration/automation-jobs-enqueue.test.ts`
- `tests/integration/automation-rpc-create-task.test.ts`
- `tests/integration/automation-rpc-reassign.test.ts`
- `tests/integration/automation-rpc-move-stage.test.ts`
- `tests/integration/automation-rpc-tags.test.ts`
- `tests/integration/automation-rpc-update-field.test.ts`
- `tests/integration/automation-rpc-create-deal.test.ts`
- `tests/integration/automation-rpc-log-activity.test.ts`
- `tests/integration/automation-rpc-create-alert.test.ts`
- `tests/integration/notify-assigned-to-record.test.ts`
- `tests/integration/automation-engine-enqueue.test.ts`
- `tests/integration/automation-engine-execute-action.test.ts`
- `tests/integration/automation-engine-process-job.test.ts`
- `tests/integration/automation-engine-tick.test.ts`
- `tests/integration/automations-tick-route.test.ts`
- `tests/integration/automations-crud.test.ts`
- `tests/integration/notifications-server.test.ts`
- `tests/unit/automation-labels.test.ts`
- `tests/unit/trigger-picker-dialog.test.tsx`
- `tests/unit/automation-editor.test.tsx`
- `tests/unit/node-config-dialog.test.tsx`
- `tests/unit/automation-card.test.tsx`
- `tests/unit/automation-history-tab.test.tsx`
- `tests/unit/header-notifications.test.tsx`
- `tests/unit/notifications-list.test.tsx`

**Testes (Modify):**
- `tests/unit/placeholder-pages.test.tsx` — remover a linha de Automações.
- `tests/unit/command-palette.test.tsx` — novas entradas.
- `tests/integration/seed.test.ts` — ajustar contagens.

---

## Task 1: Migration — enums + tabela `automations`

**Files:**
- Create: `supabase/migrations/20260901010000_automations.sql`
- Create: `tests/integration/automations-schema.test.ts`
- Modify: `src/types/database.types.ts` (regenerado)

**Interfaces:**
- Consumes: `organizations`, `profiles`, `public.user_organization_ids()`.
- Produces: enums `automation_trigger_type`, `automation_job_status`, `automation_run_status`, `notification_type`; tabela `automations` (`id, organization_id, name, description, trigger_type, trigger_config, graph, is_active, run_count, last_run_at, last_error, created_by, created_at, updated_at`).

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010000_automations.sql`:

```sql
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
```

- [ ] **Step 2: Aplicar a migration na nuvem**

Via MCP `mcp__supabase__apply_migration` com `name: "20260901010000_automations"` e `query` = o conteúdo do arquivo.

- [ ] **Step 3: Regenerar os tipos**

Run: `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`
Expected: `automations` aparece em `Tables`, os quatro enums novos em `Enums`.

- [ ] **Step 4: Escrever o teste de schema**

Criar `tests/integration/automations-schema.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

const MINIMAL_GRAPH = {
  nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }],
  edges: [],
}

describe('automations — schema e RLS', () => {
  it('organização A não vê nem edita automação da organização B', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`auto-a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`auto-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`auto-b-${suffix}@teste.local`, 'senha-teste-123')
    const clientB = await signIn(`auto-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'Auto A', org_slug: `auto-a-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Auto B', org_slug: `auto-b-${suffix}` })

    const { data: automation, error: insertError } = await clientA
      .from('automations')
      .insert({ organization_id: orgAId, name: 'Lead novo', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
      .select()
      .single()
    expect(insertError).toBeNull()
    expect(automation!.is_active).toBe(true)
    expect(automation!.run_count).toBe(0)

    const { data: seenByB } = await clientB.from('automations').select('*').eq('id', automation!.id)
    expect(seenByB).toEqual([])

    const { error: updateByBError } = await clientB
      .from('automations').update({ name: 'invasão' }).eq('id', automation!.id)
    // RLS silenciosamente não afeta linhas (0 rows), não retorna erro — a prova real é que o nome
    // não mudou quando lido de volta pela org A.
    expect(updateByBError).toBeNull()
    const { data: afterAttempt } = await clientA.from('automations').select('name').eq('id', automation!.id).single()
    expect(afterAttempt!.name).toBe('Lead novo')
  })

  it('insert direto com organization_id de outra org falha na RLS', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`auto-c-${suffix}@teste.local`, 'senha-teste-123')
    const clientC = await signIn(`auto-c-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`auto-d-${suffix}@teste.local`, 'senha-teste-123')
    const clientD = await signIn(`auto-d-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgC } = await clientC.rpc('create_organization', { org_name: 'Auto C', org_slug: `auto-c-${suffix}` })
    await clientD.rpc('create_organization', { org_name: 'Auto D', org_slug: `auto-d-${suffix}` })
    const orgCId = (orgC as { id: string }).id

    const { error } = await clientD
      .from('automations')
      .insert({ organization_id: orgCId, name: 'invasão', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 5: Rodar o teste**

Run: `npx vitest run tests/integration/automations-schema.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260901010000_automations.sql tests/integration/automations-schema.test.ts src/types/database.types.ts
git commit -m "feat: tabela automations com RLS por organização

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 2: Migration — `automation_jobs`, `automation_runs`, `automation_round_robin_state`

**Files:**
- Create: `supabase/migrations/20260901010100_automation_jobs_and_runs.sql`
- Modify: `tests/integration/automations-schema.test.ts` (novo `describe`)
- Modify: `src/types/database.types.ts` (regenerado)

**Interfaces:**
- Consumes: `automations` (Task 1), enum `custom_field_entity` (já existe desde a Fase 1), enums `automation_job_status`/`automation_run_status` (Task 1).
- Produces: tabelas `automation_jobs` (`id, organization_id, automation_id, record_type, record_id, trigger_payload, depth, root_event_id, status, attempts, run_after, created_at`), `automation_runs` (`id, organization_id, automation_id, job_id, record_type, record_id, root_event_id, status, path, error, created_at`), `automation_round_robin_state` (`automation_id, node_id, last_assigned_index`).

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010100_automation_jobs_and_runs.sql`:

```sql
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
```

- [ ] **Step 2: Aplicar a migration e regenerar tipos**

`mcp__supabase__apply_migration` (`name: "20260901010100_automation_jobs_and_runs"`), depois
`npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`.

- [ ] **Step 3: Escrever o teste**

Adicionar a `tests/integration/automations-schema.test.ts` (mesmos helpers já no arquivo):

```ts
describe('automation_jobs / automation_runs / automation_round_robin_state — RLS', () => {
  it('automation_jobs e automation_round_robin_state são totalmente invisíveis para um usuário autenticado', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`ajr-a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`ajr-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'AJR A', org_slug: `ajr-a-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const { data: automation } = await clientA
      .from('automations')
      .insert({ organization_id: orgAId, name: 'X', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
      .select().single()

    await admin.from('automation_jobs').insert({
      organization_id: orgAId, automation_id: automation!.id, record_type: 'lead',
      record_id: crypto.randomUUID(), root_event_id: crypto.randomUUID(),
    })

    const { data: seenJobs } = await clientA.from('automation_jobs').select('*')
    expect(seenJobs).toEqual([])

    const { data: seenState } = await clientA.from('automation_round_robin_state').select('*')
    expect(seenState).toEqual([])
  })

  it('automation_runs: organização A lê as próprias execuções, não as da B', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`ajr-b1-${suffix}@teste.local`, 'senha-teste-123')
    const clientB1 = await signIn(`ajr-b1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`ajr-b2-${suffix}@teste.local`, 'senha-teste-123')
    const clientB2 = await signIn(`ajr-b2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgB1 } = await clientB1.rpc('create_organization', { org_name: 'AJR B1', org_slug: `ajr-b1-${suffix}` })
    const orgB1Id = (orgB1 as { id: string }).id
    const { data: orgB2 } = await clientB2.rpc('create_organization', { org_name: 'AJR B2', org_slug: `ajr-b2-${suffix}` })
    const orgB2Id = (orgB2 as { id: string }).id

    const { data: automation } = await clientB1
      .from('automations')
      .insert({ organization_id: orgB1Id, name: 'Y', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
      .select().single()

    await admin.from('automation_runs').insert({
      organization_id: orgB1Id, automation_id: automation!.id, record_type: 'lead',
      record_id: crypto.randomUUID(), root_event_id: crypto.randomUUID(), status: 'success',
    })

    const { data: seenByOwner } = await clientB1.from('automation_runs').select('*').eq('automation_id', automation!.id)
    expect(seenByOwner).toHaveLength(1)

    const { data: seenByOther } = await clientB2.from('automation_runs').select('*').eq('automation_id', automation!.id)
    expect(seenByOther).toEqual([])
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automations-schema.test.ts`
Expected: PASS (4 testes no total do arquivo).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010100_automation_jobs_and_runs.sql tests/integration/automations-schema.test.ts src/types/database.types.ts
git commit -m "feat: tabelas automation_jobs, automation_runs e automation_round_robin_state

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 3: Migration — tabela `notifications`

**Files:**
- Create: `supabase/migrations/20260901010200_notifications.sql`
- Create: `tests/integration/notifications-schema.test.ts`
- Modify: `src/types/database.types.ts` (regenerado)

**Interfaces:**
- Consumes: `profiles`, enum `notification_type` (Task 1), enum `custom_field_entity`.
- Produces: tabela `notifications` (`id, organization_id, recipient_id, type, title, body, link_record_type, link_record_id, is_read, created_at`).

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010200_notifications.sql`:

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

alter table notifications enable row level security;

-- Diferente do padrão "_org" do resto do projeto: cada usuário só vê/edita as próprias
-- notificações, não as de toda a organização (mesmo destinatário-específico do padrão de RLS de
-- profiles). Sem policy de insert/delete — toda escrita é via RPC SECURITY DEFINER
-- (automation_create_alert, Task 16, e o trigger de Task 17), mesmo princípio de
-- organizations/invitations documentado no CLAUDE.md.
create policy "notifications_select_own" on notifications
  for select using (recipient_id = auth.uid());
create policy "notifications_update_own" on notifications
  for update using (recipient_id = auth.uid());
```

- [ ] **Step 2: Aplicar a migration e regenerar tipos**

`mcp__supabase__apply_migration` (`name: "20260901010200_notifications"`), depois regenerar tipos.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/notifications-schema.test.ts` (mesmos helpers `createConfirmedUser`/`signIn` das tasks anteriores — copiar do topo de `tests/integration/automations-schema.test.ts`):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('notifications — RLS por destinatário', () => {
  it('cada usuário só lê as próprias notificações, mesmo dentro da mesma organização', async () => {
    const suffix = Date.now()
    const user1 = await createConfirmedUser(`notif-1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`notif-1-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client1.rpc('create_organization', { org_name: 'Notif Org', org_slug: `notif-${suffix}` })
    const orgId = (org as { id: string }).id

    const user2 = await createConfirmedUser(`notif-2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`notif-2-${suffix}@teste.local`, 'senha-teste-123')
    // Inserção direta via admin em vez do fluxo de convite (create_invitation/accept_invitation
    // exige token + aceite) — o teste só precisa que os dois usuários acabem membros da mesma org.
    await admin.from('memberships').insert({ organization_id: orgId, user_id: user2.id, role: 'vendedor' })

    await admin.from('notifications').insert([
      { organization_id: orgId, recipient_id: user1.id, type: 'task_due', title: 'Para o 1' },
      { organization_id: orgId, recipient_id: user2.id, type: 'task_due', title: 'Para o 2' },
    ])

    const { data: seenBy1 } = await client1.from('notifications').select('title')
    expect(seenBy1).toEqual([{ title: 'Para o 1' }])

    const { data: seenBy2 } = await client2.from('notifications').select('title')
    expect(seenBy2).toEqual([{ title: 'Para o 2' }])
  })

  it('marcar como lida só funciona na própria notificação', async () => {
    const suffix = Date.now()
    const user1 = await createConfirmedUser(`notif-3-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`notif-3-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client1.rpc('create_organization', { org_name: 'Notif Org 2', org_slug: `notif2-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: notif } = await admin.from('notifications')
      .insert({ organization_id: orgId, recipient_id: user1.id, type: 'task_due', title: 'Teste' })
      .select().single()

    const { error } = await client1.from('notifications').update({ is_read: true }).eq('id', notif!.id)
    expect(error).toBeNull()
    const { data: after } = await client1.from('notifications').select('is_read').eq('id', notif!.id).single()
    expect(after!.is_read).toBe(true)
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/notifications-schema.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010200_notifications.sql tests/integration/notifications-schema.test.ts src/types/database.types.ts
git commit -m "feat: tabela notifications com RLS por destinatário

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 4: `src/lib/automation-graph.ts` — validação de grafo, condições e percurso

**Files:**
- Create: `src/lib/automation-graph.ts`
- Create: `tests/unit/automation-graph.test.ts`

**Interfaces:**
- Consumes: nada (puro, sem Supabase).
- Produces: tipos `AutomationNodeType`, `AutomationTriggerType`, `ConditionOperator`, `AutomationActionType`, `ConditionNodeData`, `ActionNodeData`, `AutomationNode`, `AutomationEdge`, `AutomationGraph`, `GraphValidationResult`, `WalkStep`; funções `validateAutomationGraph(graph)`, `evaluateCondition(condition, record)`, `walkGraph(graph, record)`. Consumido por: `src/server/automation-engine.ts` (Tasks 19-20), `src/server/automations.ts` (Task 23), `src/components/automations/automation-editor.tsx` (Task 27).

- [ ] **Step 1: Escrever os testes (falhando)**

Criar `tests/unit/automation-graph.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { validateAutomationGraph, evaluateCondition, walkGraph, type AutomationGraph } from '@/lib/automation-graph'

function node(id: string, type: 'trigger' | 'condition' | 'action', data: unknown = {}) {
  return { id, type, position: { x: 0, y: 0 }, data } as AutomationGraph['nodes'][number]
}

describe('validateAutomationGraph', () => {
  it('aceita um fluxo linear simples: gatilho → ação', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'create_task', params: {} })],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    expect(validateAutomationGraph(graph)).toEqual({ valid: true })
  })

  it('aceita ramificação verdadeira com os dois caminhos de uma condição', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        node('a1', 'action', { actionType: 'add_tag', params: {} }),
        node('a2', 'action', { actionType: 'reassign', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    expect(validateAutomationGraph(graph)).toEqual({ valid: true })
  })

  it('rejeita mais de um nó de gatilho', () => {
    const graph: AutomationGraph = { nodes: [node('t1', 'trigger'), node('t2', 'trigger')], edges: [] }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors[0]).toMatch(/exatamente 1 nó de gatilho/)
  })

  it('rejeita ciclo', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'add_tag', params: {} }), node('a2', 'action', { actionType: 'remove_tag', params: {} })],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 'a1', target: 'a2' },
        { id: 'e3', source: 'a2', target: 'a1' },
      ],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('ciclo'))).toBe(true)
  })

  it('rejeita nó não alcançável a partir do gatilho', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'add_tag', params: {} }), node('orphan', 'action', { actionType: 'remove_tag', params: {} })],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('orphan'))).toBe(true)
  })

  it('rejeita nó de ação com mais de uma saída', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'add_tag', params: {} }), node('a2', 'action', { actionType: 'remove_tag', params: {} }), node('a3', 'action', { actionType: 'create_alert', params: {} })],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 'a1', target: 'a2' },
        { id: 'e3', source: 'a1', target: 'a3' },
      ],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('mais de uma saída'))).toBe(true)
  })
})

describe('evaluateCondition', () => {
  const record = { 'record.value': 8000, 'record.status': 'novo', 'record.tags': ['quente', 'vip'], 'record.empty': null }

  it('equals / not_equals', () => {
    expect(evaluateCondition({ field: 'record.status', operator: 'equals', value: 'novo' }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.status', operator: 'not_equals', value: 'novo' }, record)).toBe(false)
  })

  it('gt / lt / gte / lte', () => {
    expect(evaluateCondition({ field: 'record.value', operator: 'gt', value: 5000 }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.value', operator: 'lt', value: 5000 }, record)).toBe(false)
    expect(evaluateCondition({ field: 'record.value', operator: 'gte', value: 8000 }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.value', operator: 'lte', value: 8000 }, record)).toBe(true)
  })

  it('between', () => {
    expect(evaluateCondition({ field: 'record.value', operator: 'between', value: [1000, 9000] }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.value', operator: 'between', value: [1000, 2000] }, record)).toBe(false)
  })

  it('contains em array e em string', () => {
    expect(evaluateCondition({ field: 'record.tags', operator: 'contains', value: 'vip' }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.status', operator: 'contains', value: 'nov' }, record)).toBe(true)
  })

  it('is_empty / is_not_empty', () => {
    expect(evaluateCondition({ field: 'record.empty', operator: 'is_empty' }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.status', operator: 'is_not_empty' }, record)).toBe(true)
  })
})

describe('walkGraph', () => {
  it('percorre uma cadeia linear de ações na ordem', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('a1', 'action', { actionType: 'create_task', params: { title: 'Ligar' } }),
        node('a2', 'action', { actionType: 'add_tag', params: { tagId: 'x' } }),
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }, { id: 'e2', source: 'a1', target: 'a2' }],
    }
    const steps = walkGraph(graph, {})
    expect(steps.map((s) => s.actionType)).toEqual(['create_task', 'add_tag'])
  })

  it('segue o branch verdadeiro quando a condição passa, e só ele', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        node('a1', 'action', { actionType: 'reassign', params: {} }),
        node('a2', 'action', { actionType: 'add_tag', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    const steps = walkGraph(graph, { 'record.value': 8000 })
    expect(steps.map((s) => s.actionType)).toEqual(['reassign'])
  })

  it('segue o branch falso quando a condição não passa', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        node('a1', 'action', { actionType: 'reassign', params: {} }),
        node('a2', 'action', { actionType: 'add_tag', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    const steps = walkGraph(graph, { 'record.value': 100 })
    expect(steps.map((s) => s.actionType)).toEqual(['add_tag'])
  })
})
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npx vitest run tests/unit/automation-graph.test.ts`
Expected: FAIL — `Cannot find module '@/lib/automation-graph'`.

- [ ] **Step 3: Implementar `src/lib/automation-graph.ts`**

```ts
export type AutomationNodeType = 'trigger' | 'condition' | 'action'

// Espelha o enum automation_trigger_type (Task 1) como literal — evita puxar Database aqui só por
// causa de um tipo, e mantém este arquivo sem dependência do Supabase (é puro/testável sem banco).
export type AutomationTriggerType =
  | 'lead_created' | 'deal_created' | 'deal_stage_changed' | 'deal_won' | 'deal_lost'
  | 'tag_added' | 'field_changed' | 'task_completed' | 'deal_idle'

export type ConditionOperator =
  | 'equals' | 'not_equals' | 'gt' | 'lt' | 'gte' | 'lte' | 'between' | 'contains' | 'is_empty' | 'is_not_empty'

export type AutomationActionType =
  | 'create_task' | 'reassign' | 'move_stage' | 'add_tag' | 'remove_tag'
  | 'update_field' | 'create_deal' | 'log_activity' | 'create_alert'

export type ConditionNodeData = {
  field: string // 'record.<coluna>' ou 'custom:<definition_id>'
  operator: ConditionOperator
  value?: string | number | boolean | [string | number, string | number]
}

export type ActionNodeData = {
  actionType: AutomationActionType
  params: Record<string, unknown>
}

export type AutomationNode =
  | { id: string; type: 'trigger'; position: { x: number; y: number }; data: Record<string, never> }
  | { id: string; type: 'condition'; position: { x: number; y: number }; data: ConditionNodeData }
  | { id: string; type: 'action'; position: { x: number; y: number }; data: ActionNodeData }

export type AutomationEdge = {
  id: string
  source: string
  target: string
  sourceHandle?: 'true' | 'false' | null
}

export type AutomationGraph = {
  nodes: AutomationNode[]
  edges: AutomationEdge[]
}

export type GraphValidationResult = { valid: true } | { valid: false; errors: string[] }

export function validateAutomationGraph(graph: AutomationGraph): GraphValidationResult {
  const errors: string[] = []
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]))

  const triggerNodes = graph.nodes.filter((n) => n.type === 'trigger')
  if (triggerNodes.length !== 1) {
    errors.push(`O fluxo precisa de exatamente 1 nó de gatilho (encontrados: ${triggerNodes.length}).`)
  }

  for (const edge of graph.edges) {
    if (!nodesById.has(edge.source)) errors.push(`Aresta "${edge.id}" referencia um nó de origem inexistente.`)
    if (!nodesById.has(edge.target)) errors.push(`Aresta "${edge.id}" referencia um nó de destino inexistente.`)
  }
  if (errors.length > 0) return { valid: false, errors }

  for (const node of graph.nodes) {
    const outgoing = graph.edges.filter((e) => e.source === node.id)
    if (node.type === 'condition') {
      const trueEdges = outgoing.filter((e) => e.sourceHandle === 'true')
      const falseEdges = outgoing.filter((e) => e.sourceHandle === 'false')
      if (trueEdges.length > 1) errors.push(`Nó de condição "${node.id}" tem mais de uma saída "Sim".`)
      if (falseEdges.length > 1) errors.push(`Nó de condição "${node.id}" tem mais de uma saída "Não".`)
      if (outgoing.some((e) => e.sourceHandle !== 'true' && e.sourceHandle !== 'false')) {
        errors.push(`Nó de condição "${node.id}" tem uma saída sem rótulo "Sim"/"Não".`)
      }
    }
    if (node.type === 'action' && outgoing.length > 1) {
      errors.push(`Nó de ação "${node.id}" tem mais de uma saída — ações encadeiam de forma linear.`)
    }
    if (node.type === 'trigger') {
      const incoming = graph.edges.filter((e) => e.target === node.id)
      if (incoming.length > 0) errors.push(`O nó de gatilho "${node.id}" não pode ter entrada.`)
    }
  }
  if (errors.length > 0) return { valid: false, errors }

  // Ciclo: DFS com pilha de recursão (visiting = nós no caminho atual).
  const visiting = new Set<string>()
  const visited = new Set<string>()
  let hasCycle = false
  function dfs(nodeId: string) {
    if (hasCycle) return
    visiting.add(nodeId)
    for (const edge of graph.edges.filter((e) => e.source === nodeId)) {
      if (visiting.has(edge.target)) { hasCycle = true; return }
      if (!visited.has(edge.target)) dfs(edge.target)
    }
    visiting.delete(nodeId)
    visited.add(nodeId)
  }
  for (const node of graph.nodes) {
    if (!visited.has(node.id)) dfs(node.id)
  }
  if (hasCycle) errors.push('O fluxo tem um ciclo — uma automação não pode voltar a um nó já percorrido.')

  // Alcançabilidade a partir do gatilho (BFS).
  const trigger = triggerNodes[0]
  if (trigger) {
    const reachable = new Set<string>()
    const queue = [trigger.id]
    while (queue.length > 0) {
      const current = queue.shift()!
      if (reachable.has(current)) continue
      reachable.add(current)
      for (const edge of graph.edges.filter((e) => e.source === current)) queue.push(edge.target)
    }
    for (const node of graph.nodes) {
      if (!reachable.has(node.id)) errors.push(`O nó "${node.id}" não é alcançável a partir do gatilho.`)
    }
  }

  return errors.length === 0 ? { valid: true } : { valid: false, errors }
}

export function evaluateCondition(condition: ConditionNodeData, record: Record<string, unknown>): boolean {
  const actual = record[condition.field]
  switch (condition.operator) {
    case 'equals': return actual === condition.value
    case 'not_equals': return actual !== condition.value
    case 'gt': return typeof actual === 'number' && typeof condition.value === 'number' && actual > condition.value
    case 'lt': return typeof actual === 'number' && typeof condition.value === 'number' && actual < condition.value
    case 'gte': return typeof actual === 'number' && typeof condition.value === 'number' && actual >= condition.value
    case 'lte': return typeof actual === 'number' && typeof condition.value === 'number' && actual <= condition.value
    case 'between': {
      if (!Array.isArray(condition.value) || typeof actual !== 'number') return false
      const [min, max] = condition.value
      return actual >= Number(min) && actual <= Number(max)
    }
    case 'contains': {
      if (Array.isArray(actual)) return actual.includes(condition.value)
      if (typeof actual === 'string' && typeof condition.value === 'string') return actual.includes(condition.value)
      return false
    }
    case 'is_empty': return actual === null || actual === undefined || actual === ''
    case 'is_not_empty': return actual !== null && actual !== undefined && actual !== ''
    default: return false
  }
}

export type WalkStep = { nodeId: string; actionType: AutomationActionType; params: Record<string, unknown> }

// Assume um grafo já validado por validateAutomationGraph (sem ciclo, sem saída duplicada por
// handle) — por isso a fila nunca cresce sem limite.
export function walkGraph(graph: AutomationGraph, record: Record<string, unknown>): WalkStep[] {
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]))
  const trigger = graph.nodes.find((n) => n.type === 'trigger')
  if (!trigger) return []

  const steps: WalkStep[] = []
  const queue: string[] = graph.edges.filter((e) => e.source === trigger.id).map((e) => e.target)
  const visited = new Set<string>()

  while (queue.length > 0) {
    const nodeId = queue.shift()!
    if (visited.has(nodeId)) continue
    visited.add(nodeId)
    const node = nodesById.get(nodeId)
    if (!node) continue

    if (node.type === 'action') {
      steps.push({ nodeId: node.id, actionType: node.data.actionType, params: node.data.params })
      for (const edge of graph.edges.filter((e) => e.source === node.id)) queue.push(edge.target)
    } else if (node.type === 'condition') {
      const handle = evaluateCondition(node.data, record) ? 'true' : 'false'
      for (const edge of graph.edges.filter((e) => e.source === node.id && e.sourceHandle === handle)) {
        queue.push(edge.target)
      }
    }
  }

  return steps
}
```

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npx vitest run tests/unit/automation-graph.test.ts`
Expected: PASS (14 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/automation-graph.ts tests/unit/automation-graph.test.ts
git commit -m "feat: motor puro de validação e percurso do grafo de automação

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 5: `src/lib/notifications.ts` — rótulos e contagem

**Files:**
- Create: `src/lib/notifications.ts`
- Create: `tests/unit/notifications-lib.test.ts`

**Interfaces:**
- Consumes: nada (puro).
- Produces: `NotificationType` (`'automation_alert' | 'automation_failed' | 'task_due' | 'assigned_to_record'`), `NOTIFICATION_LABELS: Record<NotificationType, string>`, `unreadCount(list)`. Consumido por: `src/components/layout/header.tsx` (Task 30), `src/app/(app)/notifications/page.tsx` (Task 31).

- [ ] **Step 1: Escrever o teste (falhando)**

Criar `tests/unit/notifications-lib.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { NOTIFICATION_LABELS, unreadCount } from '@/lib/notifications'

describe('NOTIFICATION_LABELS', () => {
  it('tem rótulo em português para os quatro tipos', () => {
    expect(NOTIFICATION_LABELS.automation_alert).toBe('Alerta de automação')
    expect(NOTIFICATION_LABELS.automation_failed).toBe('Falha em automação')
    expect(NOTIFICATION_LABELS.task_due).toBe('Tarefa vencendo')
    expect(NOTIFICATION_LABELS.assigned_to_record).toBe('Você foi atribuído')
  })
})

describe('unreadCount', () => {
  it('conta só as não lidas', () => {
    const list = [{ is_read: false }, { is_read: true }, { is_read: false }]
    expect(unreadCount(list)).toBe(2)
  })

  it('lista vazia devolve zero', () => {
    expect(unreadCount([])).toBe(0)
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/notifications-lib.test.ts`
Expected: FAIL — `Cannot find module '@/lib/notifications'`.

- [ ] **Step 3: Implementar `src/lib/notifications.ts`**

```ts
export type NotificationType = 'automation_alert' | 'automation_failed' | 'task_due' | 'assigned_to_record'

export const NOTIFICATION_LABELS: Record<NotificationType, string> = {
  automation_alert: 'Alerta de automação',
  automation_failed: 'Falha em automação',
  task_due: 'Tarefa vencendo',
  assigned_to_record: 'Você foi atribuído',
}

export function unreadCount(list: { is_read: boolean }[]): number {
  return list.filter((n) => !n.is_read).length
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/notifications-lib.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/notifications.ts tests/unit/notifications-lib.test.ts
git commit -m "feat: lib pura de rótulos e contagem de notificações

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 6: Migration — `stage_changed` passa a carregar `new_stage_type`

**Files:**
- Create: `supabase/migrations/20260901010300_deal_stage_changed_new_stage_type.sql`
- Create: `tests/integration/deal-stage-changed-payload.test.ts`

**Interfaces:**
- Consumes: `public.log_deal_activity()` (Fase 2, `supabase/migrations/20260830150500_deal_activity_and_ownership.sql`), `pipeline_stages.stage_type`.
- Produces: `log_deal_activity()` atualizada — o evento `stage_changed` em `activity_log` passa a incluir `payload.new_stage_type` (`'open' | 'won' | 'lost'`), além de `old_value`/`new_value` (que continuam sendo os UUIDs das etapas). Consumido por: a trigger de enfileiramento (Task 8), que deriva `deal_won`/`deal_lost` a partir desse campo.

- [ ] **Step 1: Escrever a migration**

`create or replace function` no mesmo nome — sem quebrar o trigger existente (`deal_activity_log` continua apontando pra ela):

Criar `supabase/migrations/20260901010300_deal_stage_changed_new_stage_type.sql`:

```sql
-- A trigger de enfileiramento de automações (Task 8) precisa saber, sem outra consulta, se a nova
-- etapa é 'won'/'lost' para derivar os gatilhos deal_won/deal_lost — sem isso teria que voltar ao
-- banco a cada evento só para essa checagem.
create or replace function public.log_deal_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_stage_type pipeline_stage_type;
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  if new.stage_id is distinct from old.stage_id then
    select stage_type into new_stage_type from pipeline_stages where id = new.stage_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (
      new.organization_id, 'deal', new.id, 'stage_changed',
      jsonb_build_object('actor_id', auth.uid(), 'old_value', old.stage_id, 'new_value', new.stage_id, 'new_stage_type', new_stage_type)
    );
  end if;

  return new;
end;
$$;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901010300_deal_stage_changed_new_stage_type"`. Não altera nenhuma tabela — não precisa regenerar tipos.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/deal-stage-changed-payload.test.ts` (helpers `createConfirmedUser`/`signIn` iguais aos anteriores):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('log_deal_activity — new_stage_type no payload de stage_changed', () => {
  it('grava new_stage_type = won ao mover para uma etapa de ganho', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`stp-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`stp-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'STP', org_slug: `stp-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stages } = await client.from('pipeline_stages').insert([
      { pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' },
      { pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' },
    ]).select()
    const openStage = stages!.find((s) => s.stage_type === 'open')!
    const wonStage = stages!.find((s) => s.stage_type === 'won')!

    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D1', pipeline_id: pipeline!.id, stage_id: openStage.id, contact_id: contact!.id,
    }).select().single()

    await client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: wonStage.id })

    const { data: events } = await client
      .from('activity_log')
      .select('payload')
      .eq('record_id', deal!.id)
      .eq('event_type', 'stage_changed')
      .order('created_at', { ascending: false })
      .limit(1)
    expect(events![0].payload.new_stage_type).toBe('won')
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/deal-stage-changed-payload.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010300_deal_stage_changed_new_stage_type.sql tests/integration/deal-stage-changed-payload.test.ts
git commit -m "feat: stage_changed carrega new_stage_type no payload para derivar deal_won/deal_lost

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 7: Migration — trigger `activity_log` → `automation_jobs`

**Files:**
- Create: `supabase/migrations/20260901010400_enqueue_automation_jobs.sql`
- Create: `tests/integration/automation-jobs-enqueue.test.ts`

**Interfaces:**
- Consumes: `activity_log` (todas as fases), `automations` (Task 1), `automation_jobs` (Task 2), `automation_trigger_type` (Task 1).
- Produces: trigger `activity_log_enqueue_automation_jobs`. Um `insert` em `activity_log` que casa com um gatilho de automação ativa da mesma organização gera 1 linha em `automation_jobs` por automação casada, propagando `depth`/`root_event_id` quando a variável de sessão `automation.context` está setada (Tasks 10-13 a setam via `set_config` antes de mudar a linha de negócio, dentro da mesma chamada RPC — ver Task 10 para o mecanismo completo).

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010400_enqueue_automation_jobs.sql`:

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
  -- Deriva o gatilho a partir de (record_type, event_type), incluindo deal_won/deal_lost a partir
  -- de new_stage_type (Task 6) — esses dois não são um event_type próprio.
  derived_trigger := case
    when new.record_type = 'lead' and new.event_type = 'created' then 'lead_created'
    when new.record_type = 'deal' and new.event_type = 'created' then 'deal_created'
    when new.record_type = 'deal' and new.event_type = 'stage_changed' and new.payload->>'new_stage_type' = 'won' then 'deal_won'
    when new.record_type = 'deal' and new.event_type = 'stage_changed' and new.payload->>'new_stage_type' = 'lost' then 'deal_lost'
    when new.record_type = 'deal' and new.event_type = 'stage_changed' then 'deal_stage_changed'
    when new.event_type = 'tag_added' then 'tag_added'
    when new.event_type = 'field_changed' then 'field_changed'
    when new.event_type = 'task_completed' then 'task_completed'
    else null
  end;

  if derived_trigger is null then
    return new;
  end if;

  -- Se a mudança que gerou este activity_log veio de uma ação de automação, as RPCs automation_*
  -- que correspondem a um evento do catálogo (Tasks 10-13) já setaram a variável de sessão
  -- automation.context via set_config(..., true) logo antes de escrever — escopada à transação da
  -- própria chamada RPC, some sozinha ao final. Propaga a árvore de cascata em vez de abrir uma
  -- nova; é isso que permite o limite de profundidade (Task 20) enxergar a cadeia inteira. Nenhuma
  -- das 5 funções de log de fases anteriores (log_deal_activity etc.) precisou mudar para isso —
  -- elas continuam gravando activity_log exatamente como sempre gravaram.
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

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901010400_enqueue_automation_jobs"`.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-jobs-enqueue.test.ts` (helpers de sempre — `createConfirmedUser`/`signIn`; `admin` porque `automation_jobs` não tem policy de leitura para usuário comum):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

const MINIMAL_GRAPH = { nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }

describe('enqueue_automation_jobs_from_activity', () => {
  it('lead criado enfileira job só para automação lead_created ativa da mesma org', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`enq-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`enq-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'ENQ A', org_slug: `enq-a-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Lead novo', trigger_type: 'lead_created', graph: MINIMAL_GRAPH,
    }).select().single()
    // automação inativa não deve gerar job
    await client.from('automations').insert({
      organization_id: orgId, name: 'Inativa', trigger_type: 'lead_created', graph: MINIMAL_GRAPH, is_active: false,
    })

    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L1' }).select().single()

    const { data: jobs } = await admin.from('automation_jobs').select('*').eq('record_id', lead!.id)
    expect(jobs).toHaveLength(1)
    expect(jobs![0].automation_id).toBe(automation!.id)
    expect(jobs![0].depth).toBe(0)
    expect(jobs![0].status).toBe('pending')
  })

  it('deal ganho deriva deal_won a partir de new_stage_type, não deal_stage_changed', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`enq-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`enq-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'ENQ B', org_slug: `enq-b-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: wonAutomation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Ganho', trigger_type: 'deal_won', graph: MINIMAL_GRAPH,
    }).select().single()
    const { data: stageChangedAutomation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Mudou etapa', trigger_type: 'deal_stage_changed', graph: MINIMAL_GRAPH,
    }).select().single()

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stages } = await client.from('pipeline_stages').insert([
      { pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' },
      { pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' },
    ]).select()
    const openStage = stages!.find((s) => s.stage_type === 'open')!
    const wonStage = stages!.find((s) => s.stage_type === 'won')!
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: openStage.id, contact_id: contact!.id,
    }).select().single()

    await client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: wonStage.id })

    const { data: jobs } = await admin.from('automation_jobs').select('automation_id').eq('record_id', deal!.id)
    const automationIds = jobs!.map((j) => j.automation_id)
    expect(automationIds).toContain(wonAutomation!.id)
    expect(automationIds).not.toContain(stageChangedAutomation!.id)
  })

})
```

(A propagação de `root_event_id`/`depth` via `automation.context` é testada na Task 10
(`automation_move_stage`), que é a primeira RPC capaz de setar essa variável de sessão dentro da
mesma transação — testá-la aqui exigiria simular a chamada RPC, não só um insert avulso.)

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-jobs-enqueue.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010400_enqueue_automation_jobs.sql tests/integration/automation-jobs-enqueue.test.ts
git commit -m "feat: activity_log enfileira automation_jobs e propaga cascata

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 8: RPC — helper de posse + `automation_create_task`

**Files:**
- Create: `supabase/migrations/20260901010500_automation_ownership_and_create_task.sql`
- Create: `tests/integration/automation-rpc-create-task.test.ts`

**Interfaces:**
- Consumes: `leads`, `contacts`, `companies`, `deals`, `tasks`, enum `task_type` (Fase 3), enum `custom_field_entity`.
- Produces: função `public.assert_automation_record_ownership(p_record_type custom_field_entity, p_record_id uuid, p_organization_id uuid) returns void` — reutilizada por **todas** as RPCs `automation_*` das Tasks 9-15; RPC `public.automation_create_task(p_organization_id, p_automation_id, p_record_type, p_record_id, p_title, p_type, p_due_in_days, p_assignee_id default null) returns tasks`.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010500_automation_ownership_and_create_task.sql`:

```sql
-- Reaproveitada por todas as RPCs automation_* (Tasks 9-15): valida que o registro alvo pertence à
-- organização informada antes de qualquer escrita. É o único ponto de checagem de posse desta fase
-- — sem checagem de auth.uid()/membership, porque o chamador (o tick) não tem sessão de usuário.
create function public.assert_automation_record_ownership(
  p_record_type custom_field_entity, p_record_id uuid, p_organization_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  case p_record_type
    when 'lead' then
      if not exists (select 1 from leads where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Lead não pertence a esta organização';
      end if;
    when 'contact' then
      if not exists (select 1 from contacts where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Contato não pertence a esta organização';
      end if;
    when 'company' then
      if not exists (select 1 from companies where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Empresa não pertence a esta organização';
      end if;
    when 'deal' then
      if not exists (select 1 from deals where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Negócio não pertence a esta organização';
      end if;
  end case;
end;
$$;

create function public.automation_create_task(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_title text, p_type task_type, p_due_in_days integer, p_assignee_id uuid default null
) returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  new_task tasks;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  insert into tasks (organization_id, title, type, owner_id, due_date, lead_id, contact_id, company_id, deal_id)
  values (
    p_organization_id, p_title, p_type, p_assignee_id, (current_date + (p_due_in_days || ' days')::interval)::date,
    case when p_record_type = 'lead' then p_record_id end,
    case when p_record_type = 'contact' then p_record_id end,
    case when p_record_type = 'company' then p_record_id end,
    case when p_record_type = 'deal' then p_record_id end
  )
  returning * into new_task;

  return new_task;
end;
$$;

-- As RPCs automation_* não têm checagem de auth.uid()/membership (o chamador é o motor, sem sessão
-- de usuário) — a posse do registro é toda a fronteira de segurança. Sem restringir o EXECUTE,
-- qualquer cliente autenticado chamaria isso direto via PostgREST com um (organization_id,
-- record_id) de QUALQUER organização que ele mesmo escolha (a checagem de posse valida consistência
-- interna do par, não que o CHAMADOR pertence a essa org) — brecha de escrita cross-tenant. Mesmo
-- padrão de revoke/grant que toda RPC SECURITY DEFINER anterior do projeto já segue
-- (create_organization, move_deal_to_stage, etc.), mas aqui restrito a service_role, não
-- authenticated — nenhuma sessão de usuário comum deve chamar RPC de automação diretamente.
revoke all on function public.assert_automation_record_ownership(custom_field_entity, uuid, uuid) from public;
grant execute on function public.assert_automation_record_ownership(custom_field_entity, uuid, uuid) to service_role;

revoke all on function public.automation_create_task(uuid, uuid, custom_field_entity, uuid, text, task_type, integer, uuid) from public;
grant execute on function public.automation_create_task(uuid, uuid, custom_field_entity, uuid, text, task_type, integer, uuid) to service_role;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901010500_automation_ownership_and_create_task"`.

**Teste adicional obrigatório:** além do teste de posse abaixo, provar que um cliente autenticado
comum (não `admin`/service_role) recebe erro de permissão ao chamar `automation_create_task`
diretamente — mesmo com um par `(organization_id, record_id)` que passaria na checagem de posse. É
o teste que prova o `revoke`/`grant` acima, não só a lógica de posse.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-create-task.test.ts` (helpers `createConfirmedUser`/`signIn` de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_create_task', () => {
  it('cria a tarefa vinculada ao lead com o prazo relativo calculado', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-task-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-task-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'RPC Task A', org_slug: `rpc-task-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    // O tick chama via admin (service_role) — o teste usa admin diretamente para simular esse contexto.
    const { data: task, error } = await admin.rpc('automation_create_task', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_title: 'Ligar para o lead', p_type: 'call', p_due_in_days: 1,
    })
    expect(error).toBeNull()
    expect(task.title).toBe('Ligar para o lead')
    expect(task.lead_id).toBe(lead!.id)
    expect(task.contact_id).toBeNull()

    const expectedDue = new Date()
    expectedDue.setDate(expectedDue.getDate() + 1)
    expect(task.due_date).toBe(expectedDue.toISOString().slice(0, 10))
  })

  it('rejeita quando o lead não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-task-b1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-task-b1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-task-b2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-task-b2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'RPC Task B1', org_slug: `rpc-task-b1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'RPC Task B2', org_slug: `rpc-task-b2-${suffix}` })
    const org2Id = (org2 as { id: string }).id
    const { data: leadOrg1 } = await client1.from('leads').insert({ organization_id: (org1 as { id: string }).id, name: 'L1' }).select().single()

    const { error } = await admin.rpc('automation_create_task', {
      p_organization_id: org2Id, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: leadOrg1!.id,
      p_title: 'invasão', p_type: 'call', p_due_in_days: 1,
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-create-task.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010500_automation_ownership_and_create_task.sql tests/integration/automation-rpc-create-task.test.ts
git commit -m "feat: RPC automation_create_task + helper de posse reutilizável

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 9: RPC — `automation_reassign` (fixo + round-robin)

**Files:**
- Create: `supabase/migrations/20260901010600_automation_reassign.sql`
- Create: `tests/integration/automation-rpc-reassign.test.ts`

**Interfaces:**
- Consumes: `public.assert_automation_record_ownership` (Task 8), `leads`/`contacts`/`companies`/`deals`, `automation_round_robin_state` (Task 2).
- Produces: RPC `public.automation_reassign(p_organization_id, p_automation_id, p_node_id, p_record_type, p_record_id, p_mode, p_user_id default null, p_member_ids default null) returns void`. `p_mode = 'fixed'` usa `p_user_id`; `p_mode = 'round_robin'` usa `p_member_ids` e avança `automation_round_robin_state.last_assigned_index` sob `for update`.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010600_automation_reassign.sql`:

```sql
create function public.automation_reassign(
  p_organization_id uuid, p_automation_id uuid, p_node_id text,
  p_record_type custom_field_entity, p_record_id uuid,
  p_mode text, p_user_id uuid default null, p_member_ids uuid[] default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user_id uuid;
  state_row automation_round_robin_state;
  next_index integer;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  if p_mode = 'fixed' then
    if p_user_id is null then
      raise exception 'Usuário fixo não informado para a ação de atribuição';
    end if;
    target_user_id := p_user_id;
  elsif p_mode = 'round_robin' then
    if p_member_ids is null or array_length(p_member_ids, 1) is null or array_length(p_member_ids, 1) = 0 then
      raise exception 'Lista de membros do round-robin está vazia';
    end if;

    insert into automation_round_robin_state (automation_id, node_id, last_assigned_index)
    values (p_automation_id, p_node_id, -1)
    on conflict (automation_id, node_id) do nothing;

    -- for update trava a linha até o commit desta transação: duas execuções concorrentes do mesmo
    -- nó de round-robin não conseguem ler o mesmo last_assigned_index e atribuir o mesmo próximo
    -- membro duas vezes.
    select * into state_row from automation_round_robin_state
      where automation_id = p_automation_id and node_id = p_node_id for update;

    next_index := (state_row.last_assigned_index + 1) % array_length(p_member_ids, 1);
    target_user_id := p_member_ids[next_index + 1]; -- arrays do Postgres são 1-indexados

    update automation_round_robin_state set last_assigned_index = next_index
      where automation_id = p_automation_id and node_id = p_node_id;
  else
    raise exception 'Modo de atribuição inválido: %', p_mode;
  end if;

  case p_record_type
    when 'lead' then update leads set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'contact' then update contacts set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'company' then update companies set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'deal' then update deals set owner_id = target_user_id, updated_at = now() where id = p_record_id;
  end case;
end;
$$;

-- Mesmo motivo da Task 8: sem RLS/auth.uid() para proteger esta RPC, restringir o EXECUTE é a
-- fronteira de segurança contra chamada direta por um cliente autenticado comum.
revoke all on function public.automation_reassign(uuid, uuid, text, custom_field_entity, uuid, text, uuid, uuid[]) from public;
grant execute on function public.automation_reassign(uuid, uuid, text, custom_field_entity, uuid, text, uuid, uuid[]) to service_role;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901010600_automation_reassign"`.

**Teste adicional:** provar que um cliente autenticado comum recebe erro de permissão ao chamar
`automation_reassign` diretamente.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-reassign.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_reassign', () => {
  it('modo fixed atribui o usuário informado', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`rpc-reassign-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-reassign-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Reassign A', org_slug: `reassign-a-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    const { error } = await admin.rpc('automation_reassign', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_node_id: 'n1',
      p_record_type: 'deal', p_record_id: deal!.id, p_mode: 'fixed', p_user_id: user.id,
    })
    expect(error).toBeNull()
    const { data: after } = await client.from('deals').select('owner_id').eq('id', deal!.id).single()
    expect(after!.owner_id).toBe(user.id)
  })

  it('modo round_robin distribui em ordem e cicla de volta ao início', async () => {
    const suffix = Date.now()
    const u1 = await createConfirmedUser(`rpc-rr-1-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-rr-1-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'RR Org', org_slug: `rr-${suffix}` })
    const orgId = (org as { id: string }).id
    const u2 = await createConfirmedUser(`rpc-rr-2-${suffix}@teste.local`, 'senha-teste-123')
    const u3 = await createConfirmedUser(`rpc-rr-3-${suffix}@teste.local`, 'senha-teste-123')
    const members = [u1.id, u2.id, u3.id]

    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    // automation_round_robin_state.automation_id tem FK pra automations(id) (Task 2) — precisa ser
    // uma automação real, não um UUID solto, senão o insert dentro da RPC falha por violação de FK
    // (silenciosamente, se o chamador não checar o `error` do rpc(), como este teste não checava
    // antes desta correção).
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'RR', trigger_type: 'lead_created',
      graph: { nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] },
    }).select().single()
    const automationId = automation!.id

    const assigned: string[] = []
    for (let i = 0; i < 4; i++) {
      const { error } = await admin.rpc('automation_reassign', {
        p_organization_id: orgId, p_automation_id: automationId, p_node_id: 'rr1',
        p_record_type: 'lead', p_record_id: lead!.id, p_mode: 'round_robin', p_member_ids: members,
      })
      expect(error).toBeNull()
      const { data: after } = await client.from('leads').select('owner_id').eq('id', lead!.id).single()
      assigned.push(after!.owner_id!)
    }
    expect(assigned).toEqual([u1.id, u2.id, u3.id, u1.id])
  })

  it('rejeita quando o registro não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-reassign-c1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-reassign-c1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-reassign-c2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-reassign-c2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'C1', org_slug: `reassign-c1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'C2', org_slug: `reassign-c2-${suffix}` })
    const { data: lead1 } = await client1.from('leads').insert({ organization_id: (org1 as { id: string }).id, name: 'L1' }).select().single()

    const { error } = await admin.rpc('automation_reassign', {
      p_organization_id: (org2 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_node_id: 'n1',
      p_record_type: 'lead', p_record_id: lead1!.id, p_mode: 'fixed', p_user_id: crypto.randomUUID(),
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-reassign.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010600_automation_reassign.sql tests/integration/automation-rpc-reassign.test.ts
git commit -m "feat: RPC automation_reassign com round-robin atômico

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 10: RPC — `automation_move_stage`

**Files:**
- Create: `supabase/migrations/20260901010700_automation_move_stage.sql`
- Create: `tests/integration/automation-rpc-move-stage.test.ts`

**Interfaces:**
- Consumes: `public.assert_automation_record_ownership` (Task 8), `deals`, `pipeline_stages`, `loss_reasons`.
- Produces: RPC `public.automation_move_stage(p_organization_id, p_automation_id, p_deal_id, p_stage_id, p_root_event_id, p_depth, p_loss_reason_id default null) returns deals`. É a primeira das 5 RPCs "que correspondem a um evento do catálogo" (junto de `automation_add_tag`/`automation_remove_tag`/`automation_update_field`/`automation_create_deal`, Tasks 11-13) — estabelece o padrão `perform set_config('automation.context', ..., true)` que as outras 4 repetem.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010700_automation_move_stage.sql`:

```sql
create function public.automation_move_stage(
  p_organization_id uuid, p_automation_id uuid, p_deal_id uuid,
  p_stage_id uuid, p_root_event_id uuid, p_depth integer, p_loss_reason_id uuid default null
) returns deals
language plpgsql
security definer
set search_path = public
as $$
declare
  src deals;
  target_stage pipeline_stages;
  updated_deal deals;
begin
  perform public.assert_automation_record_ownership('deal', p_deal_id, p_organization_id);
  select * into src from deals where id = p_deal_id;

  select * into target_stage from pipeline_stages where id = p_stage_id and pipeline_id = src.pipeline_id;
  if not found then
    raise exception 'Etapa não pertence ao pipeline deste negócio';
  end if;

  if target_stage.stage_type = 'lost' and p_loss_reason_id is null then
    raise exception 'Mover para uma etapa de perda exige um motivo de perda configurado nesta ação';
  end if;
  if p_loss_reason_id is not null and not exists (
    select 1 from loss_reasons where id = p_loss_reason_id and organization_id = p_organization_id
  ) then
    raise exception 'Motivo de perda não pertence a esta organização';
  end if;

  -- Variável de sessão escopada a esta transação (is_local = true): a trigger de enfileiramento
  -- (Task 7), disparada pela AFTER UPDATE de log_deal_activity mais abaixo, lê isso pra propagar a
  -- cascata em vez de abrir uma árvore nova. log_deal_activity não muda — continua gravando
  -- activity_log exatamente como grava para uma mudança feita por um usuário.
  perform set_config(
    'automation.context',
    jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text,
    true
  );

  update deals set
    stage_id = p_stage_id,
    stage_entered_at = case when p_stage_id is distinct from src.stage_id then now() else stage_entered_at end,
    loss_reason_id = case when target_stage.stage_type = 'lost' then p_loss_reason_id else null end,
    closed_at = case when target_stage.stage_type in ('won', 'lost') then now() else null end,
    updated_at = now()
  where id = p_deal_id
  returning * into updated_deal;

  return updated_deal;
end;
$$;

revoke all on function public.automation_move_stage(uuid, uuid, uuid, uuid, uuid, integer, uuid) from public;
grant execute on function public.automation_move_stage(uuid, uuid, uuid, uuid, uuid, integer, uuid) to service_role;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901010700_automation_move_stage"`.

**Teste adicional:** provar que um cliente autenticado comum recebe erro de permissão ao chamar
`automation_move_stage` diretamente.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-move-stage.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

const MINIMAL_GRAPH = { nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }

async function setupPipelineAndDeal(client: ReturnType<typeof createClient>, orgId: string) {
  const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
  const { data: stages } = await client.from('pipeline_stages').insert([
    { pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' },
    { pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' },
    { pipeline_id: pipeline!.id, name: 'Perdido', position: 2, stage_type: 'lost' },
  ]).select()
  const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
  const openStage = stages!.find((s) => s.stage_type === 'open')!
  const { data: deal } = await client.from('deals').insert({
    organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: openStage.id, contact_id: contact!.id,
  }).select().single()
  return { deal: deal!, stages: stages!, pipeline: pipeline! }
}

describe('automation_move_stage', () => {
  it('move para etapa aberta sem exigir motivo de perda', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-mv-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'MV A', org_slug: `mv-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { deal, stages } = await setupPipelineAndDeal(client, orgId)
    const wonStage = stages.find((s) => s.stage_type === 'won')!

    const { data: updated, error } = await admin.rpc('automation_move_stage', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: wonStage.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).toBeNull()
    expect(updated.stage_id).toBe(wonStage.id)
    expect(updated.closed_at).not.toBeNull()
  })

  it('rejeita mover para etapa de perda sem motivo', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-mv-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'MV B', org_slug: `mv-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { deal, stages } = await setupPipelineAndDeal(client, orgId)
    const lostStage = stages.find((s) => s.stage_type === 'lost')!

    const { error } = await admin.rpc('automation_move_stage', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: lostStage.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })

  it('propaga root_event_id e incrementa depth na cascata via automation.context', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-mv-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'MV C', org_slug: `mv-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { deal, stages } = await setupPipelineAndDeal(client, orgId)
    const wonStage = stages.find((s) => s.stage_type === 'won')!

    // Automação que reage ao próprio efeito da RPC (deal_won) — não é chamada pela RPC, só precisa
    // existir para a trigger de enfileiramento (Task 7) ter o que casar.
    const { data: reactAutomation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Reage a ganho', trigger_type: 'deal_won', graph: MINIMAL_GRAPH,
    }).select().single()

    const rootEventId = crypto.randomUUID()
    await admin.rpc('automation_move_stage', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: wonStage.id, p_root_event_id: rootEventId, p_depth: 2,
    })

    const { data: jobs } = await admin.from('automation_jobs')
      .select('depth, root_event_id').eq('automation_id', reactAutomation!.id).eq('record_id', deal.id)
    expect(jobs).toHaveLength(1)
    expect(jobs![0].depth).toBe(3)
    expect(jobs![0].root_event_id).toBe(rootEventId)
  })

  it('rejeita quando o negócio não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-d1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-mv-d1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-mv-d2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-mv-d2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'MV D1', org_slug: `mv-d1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'MV D2', org_slug: `mv-d2-${suffix}` })
    const { deal, stages } = await setupPipelineAndDeal(client1, (org1 as { id: string }).id)
    const wonStage = stages.find((s) => s.stage_type === 'won')!

    const { error } = await admin.rpc('automation_move_stage', {
      p_organization_id: (org2 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: wonStage.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-move-stage.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010700_automation_move_stage.sql tests/integration/automation-rpc-move-stage.test.ts
git commit -m "feat: RPC automation_move_stage com propagação de cascata via automation.context

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 11: RPCs — `automation_add_tag` e `automation_remove_tag`

**Files:**
- Create: `supabase/migrations/20260901010800_automation_tags.sql`
- Create: `tests/integration/automation-rpc-tags.test.ts`

**Interfaces:**
- Consumes: `public.assert_automation_record_ownership` (Task 8), `tags`, `lead_tags`/`contact_tags`/`company_tags`/`deal_tags` (Fase 1/2).
- Produces: RPCs `public.automation_add_tag(p_organization_id, p_automation_id, p_record_type, p_record_id, p_tag_id, p_root_event_id, p_depth) returns void` e `public.automation_remove_tag(...)` (mesma assinatura).

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010800_automation_tags.sql`:

```sql
create function public.automation_add_tag(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_tag_id uuid, p_root_event_id uuid, p_depth integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);
  if not exists (select 1 from tags where id = p_tag_id and organization_id = p_organization_id) then
    raise exception 'Tag não pertence a esta organização';
  end if;

  perform set_config(
    'automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true
  );

  case p_record_type
    when 'lead' then insert into lead_tags (lead_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
    when 'contact' then insert into contact_tags (contact_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
    when 'company' then insert into company_tags (company_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
    when 'deal' then insert into deal_tags (deal_id, tag_id) values (p_record_id, p_tag_id) on conflict do nothing;
  end case;
end;
$$;

create function public.automation_remove_tag(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_tag_id uuid, p_root_event_id uuid, p_depth integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  perform set_config(
    'automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true
  );

  case p_record_type
    when 'lead' then delete from lead_tags where lead_id = p_record_id and tag_id = p_tag_id;
    when 'contact' then delete from contact_tags where contact_id = p_record_id and tag_id = p_tag_id;
    when 'company' then delete from company_tags where company_id = p_record_id and tag_id = p_tag_id;
    when 'deal' then delete from deal_tags where deal_id = p_record_id and tag_id = p_tag_id;
  end case;
end;
$$;

revoke all on function public.automation_add_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from public;
grant execute on function public.automation_add_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) to service_role;
revoke all on function public.automation_remove_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) from public;
grant execute on function public.automation_remove_tag(uuid, uuid, custom_field_entity, uuid, uuid, uuid, integer) to service_role;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901010800_automation_tags"`.

**Teste adicional:** provar que um cliente autenticado comum recebe erro de permissão ao chamar
`automation_add_tag` (basta uma das duas — o padrão de grant é idêntico para as duas).

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-tags.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_add_tag / automation_remove_tag', () => {
  it('adiciona e depois remove a tag de um lead', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-tag-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tag A', org_slug: `tag-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: tag } = await client.from('tags').insert({ organization_id: orgId, name: 'Quente' }).select().single()

    const { error: addError } = await admin.rpc('automation_add_tag', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_tag_id: tag!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(addError).toBeNull()
    const { data: afterAdd } = await client.from('lead_tags').select('*').eq('lead_id', lead!.id)
    expect(afterAdd).toHaveLength(1)

    const { error: removeError } = await admin.rpc('automation_remove_tag', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_tag_id: tag!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(removeError).toBeNull()
    const { data: afterRemove } = await client.from('lead_tags').select('*').eq('lead_id', lead!.id)
    expect(afterRemove).toEqual([])
  })

  it('adicionar a mesma tag duas vezes não duplica nem falha (on conflict do nothing)', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-tag-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tag B', org_slug: `tag-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: tag } = await client.from('tags').insert({ organization_id: orgId, name: 'VIP' }).select().single()

    for (let i = 0; i < 2; i++) {
      const { error } = await admin.rpc('automation_add_tag', {
        p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'contact', p_record_id: contact!.id,
        p_tag_id: tag!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
      })
      expect(error).toBeNull()
    }
    const { data: after } = await client.from('contact_tags').select('*').eq('contact_id', contact!.id)
    expect(after).toHaveLength(1)
  })

  it('rejeita quando a tag não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-c1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-tag-c1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-tag-c2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-tag-c2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'Tag C1', org_slug: `tag-c1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'Tag C2', org_slug: `tag-c2-${suffix}` })
    const { data: lead1 } = await client1.from('leads').insert({ organization_id: (org1 as { id: string }).id, name: 'L1' }).select().single()
    const { data: tag2 } = await client2.from('tags').insert({ organization_id: (org2 as { id: string }).id, name: 'T2' }).select().single()

    const { error } = await admin.rpc('automation_add_tag', {
      p_organization_id: (org1 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_record_type: 'lead',
      p_record_id: lead1!.id, p_tag_id: tag2!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-tags.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010800_automation_tags.sql tests/integration/automation-rpc-tags.test.ts
git commit -m "feat: RPCs automation_add_tag e automation_remove_tag

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 12: RPC — `automation_update_field` + trigger de log de `field_changed`

**Files:**
- Create: `supabase/migrations/20260901010900_automation_update_field.sql`
- Create: `tests/integration/automation-rpc-update-field.test.ts`

**Interfaces:**
- Consumes: `public.assert_automation_record_ownership` (Task 8), `custom_field_definitions`/`custom_field_values` (Fase 1).
- Produces: RPC `public.automation_update_field(p_organization_id, p_automation_id, p_record_type, p_record_id, p_field_key, p_value, p_root_event_id, p_depth) returns void` (`p_field_key` no formato `custom:<definition_id>`; `p_value` é `jsonb`); trigger nova `custom_field_values_log_activity`.

**Nota — gap pré-existente que esta task fecha:** o enum `activity_event_type` já tinha `field_changed` desde a Fase 1 (`20260830140600_activity_log.sql`), mas **nenhuma trigger jamais o gravou** — editar um campo personalizado pela UI atual não gera nenhuma linha em `activity_log`. Sem corrigir isso, o gatilho "campo alterado" do catálogo (decisão de escopo: sem cortes) nunca dispararia nem para automações nem para edições manuais. Este é o mesmo tipo de lacuna documentada como aceita no seed (Task 32) — aqui, diferente do seed, é o próprio catálogo desta fase que depende da correção, então ela entra no escopo.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901010900_automation_update_field.sql`:

```sql
-- Fecha o gap: nenhuma trigger gravava 'field_changed' em activity_log (enum existe desde a Fase 1,
-- nunca usado). Dispara tanto para edições manuais quanto para automation_update_field abaixo —
-- automation_update_field seta automation.context antes do upsert, então a trigger de
-- enfileiramento (Task 7) sabe distinguir as duas origens.
create function public.log_custom_field_value_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  def custom_field_definitions;
begin
  select * into def from custom_field_definitions where id = new.definition_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (
    new.organization_id, def.entity_type, new.record_id, 'field_changed',
    jsonb_build_object('actor_id', auth.uid(), 'definition_id', new.definition_id, 'field_name', def.name, 'new_value', new.value)
  );
  return new;
end;
$$;

create trigger custom_field_values_log_activity
  after insert or update on custom_field_values
  for each row execute function public.log_custom_field_value_activity();

create function public.automation_update_field(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_field_key text, p_value jsonb, p_root_event_id uuid, p_depth integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_definition_id uuid;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  if left(p_field_key, 7) <> 'custom:' then
    raise exception 'Esta ação só atualiza campos personalizados (chave deve começar com "custom:")';
  end if;
  target_definition_id := substring(p_field_key from 8)::uuid;

  if not exists (
    select 1 from custom_field_definitions
    where id = target_definition_id and organization_id = p_organization_id and entity_type = p_record_type
  ) then
    raise exception 'Campo personalizado não pertence a esta organização ou não é do tipo de registro correto';
  end if;

  perform set_config(
    'automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true
  );

  insert into custom_field_values (organization_id, definition_id, record_id, value)
  values (p_organization_id, target_definition_id, p_record_id, p_value)
  on conflict (definition_id, record_id) do update set value = excluded.value, updated_at = now();
end;
$$;

revoke all on function public.automation_update_field(uuid, uuid, custom_field_entity, uuid, text, jsonb, uuid, integer) from public;
grant execute on function public.automation_update_field(uuid, uuid, custom_field_entity, uuid, text, jsonb, uuid, integer) to service_role;
```

(`log_custom_field_value_activity` acima não precisa de revoke/grant — é uma função de trigger,
`returns trigger`, o Postgres não permite chamá-la via `select`/RPC/PostgREST de forma alguma.)

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901010900_automation_update_field"`.

**Teste adicional:** provar que um cliente autenticado comum recebe erro de permissão ao chamar
`automation_update_field` diretamente.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-update-field.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_update_field + log_custom_field_value_activity', () => {
  it('grava o valor e gera field_changed em activity_log', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-fld-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-fld-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'FLD A', org_slug: `fld-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: def } = await client.from('custom_field_definitions').insert({
      organization_id: orgId, entity_type: 'lead', name: 'Orçamento', field_type: 'number',
    }).select().single()

    const { error } = await admin.rpc('automation_update_field', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_field_key: `custom:${def!.id}`, p_value: 15000, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).toBeNull()

    const { data: value } = await client.from('custom_field_values').select('value').eq('definition_id', def!.id).eq('record_id', lead!.id).single()
    expect(value!.value).toBe(15000)

    const { data: events } = await client.from('activity_log').select('event_type, payload').eq('record_id', lead!.id).eq('event_type', 'field_changed')
    expect(events).toHaveLength(1)
    expect(events![0].payload.field_name).toBe('Orçamento')
  })

  it('atualização manual (fora de automação) também gera field_changed', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-fld-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-fld-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'FLD B', org_slug: `fld-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: def } = await client.from('custom_field_definitions').insert({
      organization_id: orgId, entity_type: 'contact', name: 'Segmento', field_type: 'text',
    }).select().single()

    await client.from('custom_field_values').insert({
      organization_id: orgId, definition_id: def!.id, record_id: contact!.id, value: 'Fitness',
    })

    const { data: events } = await client.from('activity_log').select('event_type').eq('record_id', contact!.id).eq('event_type', 'field_changed')
    expect(events).toHaveLength(1)
  })

  it('rejeita chave que não começa com "custom:"', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-fld-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-fld-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'FLD C', org_slug: `fld-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const { error } = await admin.rpc('automation_update_field', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_field_key: 'owner_id', p_value: 'x', p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-update-field.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901010900_automation_update_field.sql tests/integration/automation-rpc-update-field.test.ts
git commit -m "feat: RPC automation_update_field e trigger que fecha o gap de field_changed

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 13: RPC — `automation_create_deal`

**Files:**
- Create: `supabase/migrations/20260901011000_automation_create_deal.sql`
- Create: `tests/integration/automation-rpc-create-deal.test.ts`

**Interfaces:**
- Consumes: `public.assert_automation_record_ownership` (Task 8), `leads`, `pipelines`, `pipeline_stages`, `deals`.
- Produces: RPC `public.automation_create_deal(p_organization_id, p_automation_id, p_lead_id, p_title, p_pipeline_id, p_stage_id, p_root_event_id, p_depth) returns deals`. Só funciona quando o lead já foi convertido (`leads.converted_contact_id` não nulo) — é uma ação pensada para automações cujo gatilho opera sobre um lead; usá-la num fluxo disparado por um gatilho de negócio é erro de configuração do usuário, não um bug (falha com mensagem clara, registrada no histórico da Task 20).

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901011000_automation_create_deal.sql`:

```sql
create function public.automation_create_deal(
  p_organization_id uuid, p_automation_id uuid, p_lead_id uuid,
  p_title text, p_pipeline_id uuid, p_stage_id uuid, p_root_event_id uuid, p_depth integer
) returns deals
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_row leads;
  new_deal deals;
begin
  perform public.assert_automation_record_ownership('lead', p_lead_id, p_organization_id);
  select * into lead_row from leads where id = p_lead_id;

  if lead_row.converted_contact_id is null then
    raise exception 'Lead ainda não foi convertido em contato — não é possível criar o negócio';
  end if;

  if not exists (select 1 from pipelines where id = p_pipeline_id and organization_id = p_organization_id) then
    raise exception 'Pipeline não pertence a esta organização';
  end if;
  if not exists (select 1 from pipeline_stages where id = p_stage_id and pipeline_id = p_pipeline_id) then
    raise exception 'Etapa não pertence ao pipeline informado';
  end if;

  perform set_config(
    'automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true
  );

  insert into deals (organization_id, title, pipeline_id, stage_id, contact_id, owner_id)
  values (p_organization_id, p_title, p_pipeline_id, p_stage_id, lead_row.converted_contact_id, lead_row.owner_id)
  returning * into new_deal;

  return new_deal;
end;
$$;

revoke all on function public.automation_create_deal(uuid, uuid, uuid, text, uuid, uuid, uuid, integer) from public;
grant execute on function public.automation_create_deal(uuid, uuid, uuid, text, uuid, uuid, uuid, integer) to service_role;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901011000_automation_create_deal"`.

**Teste adicional:** provar que um cliente autenticado comum recebe erro de permissão ao chamar
`automation_create_deal` diretamente.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-create-deal.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_create_deal', () => {
  it('cria o negócio vinculado ao contato do lead convertido', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-cd-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-cd-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CD A', org_slug: `cd-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: lead } = await client.from('leads').insert({
      organization_id: orgId, name: 'L', converted_contact_id: contact!.id,
    }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()

    const { data: deal, error } = await admin.rpc('automation_create_deal', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_lead_id: lead!.id,
      p_title: 'Negócio automático', p_pipeline_id: pipeline!.id, p_stage_id: stage!.id,
      p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).toBeNull()
    expect(deal.contact_id).toBe(contact!.id)
    expect(deal.title).toBe('Negócio automático')
  })

  it('rejeita quando o lead ainda não foi convertido', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-cd-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-cd-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CD B', org_slug: `cd-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()

    const { error } = await admin.rpc('automation_create_deal', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_lead_id: lead!.id,
      p_title: 'X', p_pipeline_id: pipeline!.id, p_stage_id: stage!.id,
      p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
    expect(error!.message).toMatch(/convertido/)
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-create-deal.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901011000_automation_create_deal.sql tests/integration/automation-rpc-create-deal.test.ts
git commit -m "feat: RPC automation_create_deal (só para lead já convertido)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 14: RPC — `automation_log_activity`

**Files:**
- Create: `supabase/migrations/20260901011100_automation_log_activity.sql`
- Create: `tests/integration/automation-rpc-log-activity.test.ts`

**Interfaces:**
- Consumes: `public.assert_automation_record_ownership` (Task 8), `activities`, enum `activity_type` (Fase 3).
- Produces: RPC `public.automation_log_activity(p_organization_id, p_automation_id, p_record_type, p_record_id, p_activity_type, p_result default null, p_observations default null) returns activities`. Não é uma das 5 RPCs de cascata — "atividade registrada" não é um `automation_trigger_type` do catálogo, então não recebe `p_root_event_id`/`p_depth`.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901011100_automation_log_activity.sql`:

```sql
create function public.automation_log_activity(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_activity_type activity_type, p_result text default null, p_observations text default null
) returns activities
language plpgsql
security definer
set search_path = public
as $$
declare
  new_activity activities;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  insert into activities (organization_id, type, occurred_at, lead_id, contact_id, company_id, deal_id, result, observations)
  values (
    p_organization_id, p_activity_type, now(),
    case when p_record_type = 'lead' then p_record_id end,
    case when p_record_type = 'contact' then p_record_id end,
    case when p_record_type = 'company' then p_record_id end,
    case when p_record_type = 'deal' then p_record_id end,
    p_result, p_observations
  )
  returning * into new_activity;

  return new_activity;
end;
$$;

revoke all on function public.automation_log_activity(uuid, uuid, custom_field_entity, uuid, activity_type, text, text) from public;
grant execute on function public.automation_log_activity(uuid, uuid, custom_field_entity, uuid, activity_type, text, text) to service_role;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901011100_automation_log_activity"`.

**Teste adicional:** provar que um cliente autenticado comum recebe erro de permissão ao chamar
`automation_log_activity` diretamente.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-log-activity.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_log_activity', () => {
  it('cria a atividade vinculada ao negócio com resultado e observações', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-log-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-log-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'LOG A', org_slug: `log-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    const { data: activity, error } = await admin.rpc('automation_log_activity', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'deal', p_record_id: deal!.id,
      p_activity_type: 'note', p_result: 'Automação executada', p_observations: 'Onboarding iniciado',
    })
    expect(error).toBeNull()
    expect(activity.deal_id).toBe(deal!.id)
    expect(activity.result).toBe('Automação executada')
  })

  it('rejeita quando o negócio não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-log-b1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-log-b1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-log-b2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-log-b2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'LOG B1', org_slug: `log-b1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'LOG B2', org_slug: `log-b2-${suffix}` })
    const { data: pipeline } = await client1.from('pipelines').insert({ organization_id: (org1 as { id: string }).id, name: 'P' }).select().single()
    const { data: stage } = await client1.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client1.from('contacts').insert({ organization_id: (org1 as { id: string }).id, name: 'C' }).select().single()
    const { data: deal } = await client1.from('deals').insert({
      organization_id: (org1 as { id: string }).id, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    const { error } = await admin.rpc('automation_log_activity', {
      p_organization_id: (org2 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_record_type: 'deal', p_record_id: deal!.id,
      p_activity_type: 'note',
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-log-activity.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901011100_automation_log_activity.sql tests/integration/automation-rpc-log-activity.test.ts
git commit -m "feat: RPC automation_log_activity

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 15: RPC — `automation_create_alert`

**Files:**
- Create: `supabase/migrations/20260901011200_automation_create_alert.sql`
- Create: `tests/integration/automation-rpc-create-alert.test.ts`

**Interfaces:**
- Consumes: `public.assert_automation_record_ownership` (Task 8), `memberships`, `notifications` (Task 3).
- Produces: RPC `public.automation_create_alert(p_organization_id, p_automation_id, p_recipient_id, p_title, p_body default null, p_record_type default null, p_record_id default null) returns notifications` — insere com `type = 'automation_alert'`. É a RPC que a ação "criar alerta" chama; usada de novo pelo motor (Task 21) com `type = 'automation_failed'` quando um job esgota as tentativas.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901011200_automation_create_alert.sql`:

```sql
create function public.automation_create_alert(
  p_organization_id uuid, p_automation_id uuid, p_recipient_id uuid,
  p_title text, p_body text default null, p_record_type custom_field_entity default null, p_record_id uuid default null,
  p_type notification_type default 'automation_alert'
) returns notifications
language plpgsql
security definer
set search_path = public
as $$
declare
  new_notification notifications;
begin
  if not exists (
    select 1 from memberships where organization_id = p_organization_id and user_id = p_recipient_id
  ) then
    raise exception 'Destinatário não é membro desta organização';
  end if;

  if p_record_type is not null then
    perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);
  end if;

  insert into notifications (organization_id, recipient_id, type, title, body, link_record_type, link_record_id)
  values (p_organization_id, p_recipient_id, p_type, p_title, p_body, p_record_type, p_record_id)
  returning * into new_notification;

  return new_notification;
end;
$$;

revoke all on function public.automation_create_alert(uuid, uuid, uuid, text, text, custom_field_entity, uuid, notification_type) from public;
grant execute on function public.automation_create_alert(uuid, uuid, uuid, text, text, custom_field_entity, uuid, notification_type) to service_role;
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901011200_automation_create_alert"`.

**Teste adicional:** provar que um cliente autenticado comum recebe erro de permissão ao chamar
`automation_create_alert` diretamente.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/automation-rpc-create-alert.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('automation_create_alert', () => {
  it('cria a notificação para um membro da organização', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`rpc-alert-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-alert-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Alert A', org_slug: `alert-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const { data: notification, error } = await admin.rpc('automation_create_alert', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_recipient_id: user.id,
      p_title: 'Lead quente!', p_body: 'Responda rápido', p_record_type: 'lead', p_record_id: lead!.id,
    })
    expect(error).toBeNull()
    expect(notification.type).toBe('automation_alert')
    expect(notification.recipient_id).toBe(user.id)
    expect(notification.is_read).toBe(false)
  })

  it('aceita type = automation_failed para o alerta de job esgotado (Task 21)', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`rpc-alert-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-alert-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Alert B', org_slug: `alert-b-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: notification, error } = await admin.rpc('automation_create_alert', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_recipient_id: user.id,
      p_title: 'Automação falhou', p_type: 'automation_failed',
    })
    expect(error).toBeNull()
    expect(notification.type).toBe('automation_failed')
  })

  it('rejeita destinatário que não é membro da organização', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-alert-c1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-alert-c1-${suffix}@teste.local`, 'senha-teste-123')
    const outsider = await createConfirmedUser(`rpc-alert-c2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'Alert C1', org_slug: `alert-c1-${suffix}` })

    const { error } = await admin.rpc('automation_create_alert', {
      p_organization_id: (org1 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_recipient_id: outsider.id,
      p_title: 'invasão',
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/automation-rpc-create-alert.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901011200_automation_create_alert.sql tests/integration/automation-rpc-create-alert.test.ts
git commit -m "feat: RPC automation_create_alert

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 16: Migration — trigger de sistema `notify_assigned_to_record`

**Files:**
- Create: `supabase/migrations/20260901011300_notify_assigned_to_record.sql`
- Create: `tests/integration/notify-assigned-to-record.test.ts`

**Interfaces:**
- Consumes: `deals`, `leads`, `notifications` (Task 3).
- Produces: função `public.notify_assigned_to_record()` (recebe o `record_type` como argumento de trigger, `TG_ARGV[0]`, reaproveitada por duas triggers) + triggers `deals_notify_assigned_to_record`/`leads_notify_assigned_to_record`.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901011300_notify_assigned_to_record.sql`:

```sql
-- Reaproveitada por deals e leads via TG_ARGV — evita duas funções quase idênticas.
create function public.notify_assigned_to_record()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_id is distinct from old.owner_id
     and new.owner_id is not null
     and new.owner_id is distinct from auth.uid() then
    insert into notifications (organization_id, recipient_id, type, title, link_record_type, link_record_id)
    values (
      new.organization_id, new.owner_id, 'assigned_to_record', 'Você foi atribuído a um registro',
      TG_ARGV[0]::custom_field_entity, new.id
    );
  end if;
  return new;
end;
$$;

create trigger deals_notify_assigned_to_record
  after update on deals
  for each row execute function public.notify_assigned_to_record('deal');

create trigger leads_notify_assigned_to_record
  after update on leads
  for each row execute function public.notify_assigned_to_record('lead');
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901011300_notify_assigned_to_record"`.

- [ ] **Step 3: Escrever o teste**

Criar `tests/integration/notify-assigned-to-record.test.ts` (helpers de sempre):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('notify_assigned_to_record', () => {
  it('notifica o novo responsável quando outra pessoa muda o owner_id de um negócio', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`notify-a1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`notify-a1-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client1.rpc('create_organization', { org_name: 'Notify A', org_slug: `notify-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const user2 = await createConfirmedUser(`notify-a2-${suffix}@teste.local`, 'senha-teste-123')
    await admin.from('memberships').insert({ organization_id: orgId, user_id: user2.id, role: 'vendedor' })

    const { data: pipeline } = await client1.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client1.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client1.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client1.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    await client1.from('deals').update({ owner_id: user2.id }).eq('id', deal!.id)

    const { data: notifications } = await admin.from('notifications')
      .select('*').eq('recipient_id', user2.id).eq('link_record_id', deal!.id)
    expect(notifications).toHaveLength(1)
    expect(notifications![0].type).toBe('assigned_to_record')
    expect(notifications![0].link_record_type).toBe('deal')
  })

  it('não notifica quando o próprio usuário se atribui', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`notify-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`notify-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Notify B', org_slug: `notify-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    await client.from('leads').update({ owner_id: user.id }).eq('id', lead!.id)

    const { data: notifications } = await admin.from('notifications').select('*').eq('link_record_id', lead!.id)
    expect(notifications).toEqual([])
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npx vitest run tests/integration/notify-assigned-to-record.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901011300_notify_assigned_to_record.sql tests/integration/notify-assigned-to-record.test.ts
git commit -m "feat: notifica automaticamente o novo responsável de lead/negócio

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 17: `src/server/automation-engine.ts` — `enqueueDealIdleJobs` e `enqueueTaskDueNotifications`

**Files:**
- Create: `src/server/automation-engine.ts`
- Create: `tests/integration/automation-engine-enqueue.test.ts`

**Interfaces:**
- Consumes: `automations`, `automation_jobs`, `deals`, `tasks`, `notifications` — sempre com um cliente `service_role` (`createAdminClient()`, `src/lib/supabase/admin.ts`), nunca um cliente de sessão de usuário, porque `notifications` não tem policy de `insert` para usuário comum e `automation_jobs` não tem policy nenhuma.
- Produces: `enqueueDealIdleJobs(supabase): Promise<number>` (nº de jobs criados), `enqueueTaskDueNotifications(supabase): Promise<number>` (nº de notificações criadas). Consumido por: `processAutomationTickWithClient` (Task 20).

- [ ] **Step 1: Escrever os testes (falhando)**

Criar `tests/integration/automation-engine-enqueue.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { enqueueDealIdleJobs, enqueueTaskDueNotifications } from '@/server/automation-engine'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

const MINIMAL_GRAPH = { nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }

describe('enqueueDealIdleJobs', () => {
  it('enfileira 1 job para negócio parado há mais que o limite, e não duplica numa segunda chamada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`idle-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`idle-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Idle A', org_slug: `idle-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Parado', trigger_type: 'deal_idle', trigger_config: { idle_days: 7 }, graph: MINIMAL_GRAPH,
    }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()
    const staleDate = new Date(Date.now() - 10 * 86_400_000).toISOString()
    await admin.from('deals').update({ stage_entered_at: staleDate }).eq('id', deal!.id)

    const firstRun = await enqueueDealIdleJobs(admin as never)
    expect(firstRun).toBeGreaterThanOrEqual(1)
    const { data: jobsAfterFirst } = await admin.from('automation_jobs').select('id').eq('automation_id', automation!.id).eq('record_id', deal!.id)
    expect(jobsAfterFirst).toHaveLength(1)

    await enqueueDealIdleJobs(admin as never)
    const { data: jobsAfterSecond } = await admin.from('automation_jobs').select('id').eq('automation_id', automation!.id).eq('record_id', deal!.id)
    expect(jobsAfterSecond).toHaveLength(1) // não duplicou
  })

  it('não enfileira para negócio dentro do limite nem para automação inativa', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`idle-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`idle-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Idle B', org_slug: `idle-b-${suffix}` })
    const orgId = (org as { id: string }).id
    await client.from('automations').insert({
      organization_id: orgId, name: 'Inativa', trigger_type: 'deal_idle', trigger_config: { idle_days: 1 }, graph: MINIMAL_GRAPH, is_active: false,
    })
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    // recém-criado: stage_entered_at = agora, dentro de qualquer limite razoável.
    await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    })

    await enqueueDealIdleJobs(admin as never)
    const { data: jobs } = await admin.from('automation_jobs').select('id').eq('organization_id', orgId)
    expect(jobs).toEqual([])
  })
})

describe('enqueueTaskDueNotifications', () => {
  it('cria notificação para tarefa pendente vencendo hoje com responsável, sem duplicar numa segunda chamada', async () => {
    const suffix = Date.now()
    const owner = await createConfirmedUser(`due-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`due-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Due A', org_slug: `due-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const today = new Date().toISOString().slice(0, 10)
    const { data: task } = await client.from('tasks').insert({
      organization_id: orgId, title: 'Ligar', type: 'call', owner_id: owner.id, lead_id: lead!.id, due_date: today,
    }).select().single()

    const firstRun = await enqueueTaskDueNotifications(admin as never)
    expect(firstRun).toBeGreaterThanOrEqual(1)
    const { data: after } = await admin.from('notifications').select('id').eq('recipient_id', owner.id).eq('link_record_id', task!.id)
    expect(after).toHaveLength(1)

    await enqueueTaskDueNotifications(admin as never)
    const { data: afterSecond } = await admin.from('notifications').select('id').eq('recipient_id', owner.id).eq('link_record_id', task!.id)
    expect(afterSecond).toHaveLength(1) // não duplicou
  })

  it('não notifica tarefa concluída nem tarefa sem responsável', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`due-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`due-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Due B', org_slug: `due-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const today = new Date().toISOString().slice(0, 10)
    await client.from('tasks').insert({ organization_id: orgId, title: 'Sem responsável', type: 'call', lead_id: lead!.id, due_date: today })

    await enqueueTaskDueNotifications(admin as never)
    const { data: notifications } = await admin.from('notifications').select('id').eq('organization_id', orgId)
    expect(notifications).toEqual([])
  })
})
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npx vitest run tests/integration/automation-engine-enqueue.test.ts`
Expected: FAIL — `Cannot find module '@/server/automation-engine'`.

- [ ] **Step 3: Implementar `src/server/automation-engine.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

type AutomationRow = Database['public']['Tables']['automations']['Row']

export async function enqueueDealIdleJobs(supabase: SupabaseClient<Database>): Promise<number> {
  const { data: automations, error } = await supabase
    .from('automations')
    .select('id, organization_id, trigger_config')
    .eq('trigger_type', 'deal_idle')
    .eq('is_active', true)
  if (error) throw new Error('Não foi possível carregar automações deal_idle.')

  let enqueued = 0
  for (const automation of (automations ?? []) as Pick<AutomationRow, 'id' | 'organization_id' | 'trigger_config'>[]) {
    const idleDays = Number((automation.trigger_config as { idle_days?: number } | null)?.idle_days ?? 0)
    if (!idleDays) continue

    const cutoff = new Date(Date.now() - idleDays * 86_400_000).toISOString()
    const { data: deals } = await supabase
      .from('deals')
      .select('id, stage_entered_at')
      .eq('organization_id', automation.organization_id)
      .lt('stage_entered_at', cutoff)

    for (const deal of deals ?? []) {
      const { data: existing } = await supabase
        .from('automation_jobs')
        .select('id')
        .eq('automation_id', automation.id)
        .eq('record_id', deal.id)
        .eq('trigger_payload->>stage_entered_at', deal.stage_entered_at)
        .limit(1)
      if (existing && existing.length > 0) continue

      const { error: insertError } = await supabase.from('automation_jobs').insert({
        organization_id: automation.organization_id,
        automation_id: automation.id,
        record_type: 'deal',
        record_id: deal.id,
        trigger_payload: { stage_entered_at: deal.stage_entered_at },
        root_event_id: crypto.randomUUID(),
      })
      if (!insertError) enqueued++
    }
  }
  return enqueued
}

export async function enqueueTaskDueNotifications(supabase: SupabaseClient<Database>): Promise<number> {
  const today = new Date().toISOString().slice(0, 10)
  const { data: tasks, error } = await supabase
    .from('tasks')
    .select('id, organization_id, title, owner_id')
    .eq('due_date', today)
    .eq('status', 'pending')
    .not('owner_id', 'is', null)
  if (error) throw new Error('Não foi possível carregar tarefas vencendo hoje.')

  let created = 0
  for (const task of tasks ?? []) {
    const { data: existing } = await supabase
      .from('notifications')
      .select('id')
      .eq('link_record_id', task.id)
      .eq('type', 'task_due')
      .limit(1)
    if (existing && existing.length > 0) continue

    const { error: insertError } = await supabase.from('notifications').insert({
      organization_id: task.organization_id,
      recipient_id: task.owner_id as string,
      type: 'task_due',
      title: `Tarefa vencendo hoje: ${task.title}`,
      link_record_id: task.id,
    })
    if (!insertError) created++
  }
  return created
}
```

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npx vitest run tests/integration/automation-engine-enqueue.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add src/server/automation-engine.ts tests/integration/automation-engine-enqueue.test.ts
git commit -m "feat: enqueueDealIdleJobs e enqueueTaskDueNotifications

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 18: `automation-engine.ts` — `loadAutomationRecord` e `executeAction`

**Files:**
- Modify: `src/server/automation-engine.ts`
- Create: `tests/integration/automation-engine-execute-action.test.ts`

**Interfaces:**
- Consumes: `src/lib/automation-graph.ts` (`AutomationActionType`, `WalkStep`, Task 4), as 8 RPCs `automation_*` (Tasks 8-15).
- Produces: `loadAutomationRecord(supabase, recordType, recordId): Promise<Record<string, unknown> | null>` — devolve um objeto plano com `record.<coluna>` para cada coluna da tabela e `custom:<definition_id>` para cada valor de campo personalizado, no formato que `evaluateCondition`/`walkGraph` (Task 4) esperam. `type ActionContext = { organizationId, automationId, recordType, recordId, rootEventId, depth }`. `executeAction(supabase, ctx, step): Promise<{ status: 'success' } | { status: 'error'; message: string }>` — despacha `step.actionType` pra a RPC correspondente. Consumido por: `processAutomationJob` (Task 19).

- [ ] **Step 1: Escrever os testes (falhando)**

Criar `tests/integration/automation-engine-execute-action.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { loadAutomationRecord, executeAction } from '@/server/automation-engine'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('loadAutomationRecord', () => {
  it('mescla colunas do lead com valores de campo personalizado', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`load-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`load-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Load A', org_slug: `load-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L', source: 'site' }).select().single()
    const { data: def } = await client.from('custom_field_definitions').insert({
      organization_id: orgId, entity_type: 'lead', name: 'Orçamento', field_type: 'number',
    }).select().single()
    await client.from('custom_field_values').insert({ organization_id: orgId, definition_id: def!.id, record_id: lead!.id, value: 9000 })

    const record = await loadAutomationRecord(admin as never, 'lead', lead!.id)
    expect(record!['record.name']).toBe('L')
    expect(record!['record.source']).toBe('site')
    expect(record![`custom:${def!.id}`]).toBe(9000)
  })

  it('devolve null quando o registro não existe', async () => {
    const record = await loadAutomationRecord(admin as never, 'lead', crypto.randomUUID())
    expect(record).toBeNull()
  })
})

describe('executeAction', () => {
  it('create_task chama a RPC e devolve success', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`exec-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`exec-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Exec A', org_slug: `exec-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const result = await executeAction(admin as never, {
      organizationId: orgId, automationId: crypto.randomUUID(), recordType: 'lead', recordId: lead!.id,
      rootEventId: crypto.randomUUID(), depth: 0,
    }, { nodeId: 'a1', actionType: 'create_task', params: { title: 'Ligar', type: 'call', dueInDays: 1 } })
    expect(result.status).toBe('success')
    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toHaveLength(1)
  })

  it('move_stage com recordType diferente de deal devolve error sem chamar a RPC', async () => {
    const result = await executeAction(admin as never, {
      organizationId: crypto.randomUUID(), automationId: crypto.randomUUID(), recordType: 'lead', recordId: crypto.randomUUID(),
      rootEventId: crypto.randomUUID(), depth: 0,
    }, { nodeId: 'a1', actionType: 'move_stage', params: { stageId: crypto.randomUUID() } })
    expect(result.status).toBe('error')
  })

  it('falha da RPC (ex.: tag inexistente) devolve status error com a mensagem, sem lançar', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`exec-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`exec-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Exec B', org_slug: `exec-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const result = await executeAction(admin as never, {
      organizationId: orgId, automationId: crypto.randomUUID(), recordType: 'lead', recordId: lead!.id,
      rootEventId: crypto.randomUUID(), depth: 0,
    }, { nodeId: 'a1', actionType: 'add_tag', params: { tagId: crypto.randomUUID() } })
    expect(result.status).toBe('error')
    if (result.status === 'error') expect(result.message).toMatch(/[Tt]ag/)
  })
})
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npx vitest run tests/integration/automation-engine-execute-action.test.ts`
Expected: FAIL — `loadAutomationRecord`/`executeAction` não exportados.

- [ ] **Step 3: Adicionar a `src/server/automation-engine.ts`**

Adicionar ao final do arquivo (mantendo os imports do topo — acrescentar `AutomationActionType`, `WalkStep` de `@/lib/automation-graph`):

```ts
import type { AutomationActionType, WalkStep } from '@/lib/automation-graph'

type AutomationRecordType = Database['public']['Enums']['custom_field_entity']

const TABLE_BY_RECORD_TYPE: Record<AutomationRecordType, 'leads' | 'contacts' | 'companies' | 'deals'> = {
  lead: 'leads', contact: 'contacts', company: 'companies', deal: 'deals',
}

export async function loadAutomationRecord(
  supabase: SupabaseClient<Database>, recordType: AutomationRecordType, recordId: string,
): Promise<Record<string, unknown> | null> {
  const table = TABLE_BY_RECORD_TYPE[recordType]
  const { data: row } = await supabase.from(table).select('*').eq('id', recordId).maybeSingle()
  if (!row) return null

  const { data: customValues } = await supabase
    .from('custom_field_values')
    .select('definition_id, value')
    .eq('record_id', recordId)

  const merged: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    merged[`record.${key}`] = value
  }
  for (const cv of customValues ?? []) {
    merged[`custom:${cv.definition_id}`] = cv.value
  }
  return merged
}

export type ActionContext = {
  organizationId: string
  automationId: string
  recordType: AutomationRecordType
  recordId: string
  rootEventId: string
  depth: number
}

export type ExecuteActionResult = { status: 'success' } | { status: 'error'; message: string }

export async function executeAction(
  supabase: SupabaseClient<Database>, ctx: ActionContext, step: WalkStep,
): Promise<ExecuteActionResult> {
  try {
    switch (step.actionType as AutomationActionType) {
      case 'create_task': {
        const p = step.params as { title: string; type: string; dueInDays: number; assigneeId?: string | null }
        const { error } = await supabase.rpc('automation_create_task', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_title: p.title, p_type: p.type as never, p_due_in_days: p.dueInDays, p_assignee_id: p.assigneeId ?? null,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'reassign': {
        const p = step.params as { mode: 'fixed' | 'round_robin'; userId?: string; memberIds?: string[] }
        const { error } = await supabase.rpc('automation_reassign', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_node_id: step.nodeId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_mode: p.mode, p_user_id: p.userId ?? null, p_member_ids: p.memberIds ?? null,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'move_stage': {
        if (ctx.recordType !== 'deal') throw new Error('A ação "mover etapa" só se aplica a negócios.')
        const p = step.params as { stageId: string; lossReasonId?: string }
        const { error } = await supabase.rpc('automation_move_stage', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_deal_id: ctx.recordId,
          p_stage_id: p.stageId, p_root_event_id: ctx.rootEventId, p_depth: ctx.depth, p_loss_reason_id: p.lossReasonId ?? null,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'add_tag':
      case 'remove_tag': {
        const p = step.params as { tagId: string }
        const rpcName = step.actionType === 'add_tag' ? 'automation_add_tag' : 'automation_remove_tag'
        const { error } = await supabase.rpc(rpcName, {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId, p_tag_id: p.tagId,
          p_root_event_id: ctx.rootEventId, p_depth: ctx.depth,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'update_field': {
        const p = step.params as { fieldKey: string; value: unknown }
        const { error } = await supabase.rpc('automation_update_field', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_field_key: p.fieldKey, p_value: p.value as never, p_root_event_id: ctx.rootEventId, p_depth: ctx.depth,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'create_deal': {
        if (ctx.recordType !== 'lead') throw new Error('A ação "criar negócio" só se aplica a fluxos disparados por lead.')
        const p = step.params as { title: string; pipelineId: string; stageId: string }
        const { error } = await supabase.rpc('automation_create_deal', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_lead_id: ctx.recordId,
          p_title: p.title, p_pipeline_id: p.pipelineId, p_stage_id: p.stageId,
          p_root_event_id: ctx.rootEventId, p_depth: ctx.depth,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'log_activity': {
        const p = step.params as { activityType: string; result?: string; observations?: string }
        const { error } = await supabase.rpc('automation_log_activity', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_activity_type: p.activityType as never, p_result: p.result ?? null, p_observations: p.observations ?? null,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'create_alert': {
        const p = step.params as { recipientId: string; title: string; body?: string }
        const { error } = await supabase.rpc('automation_create_alert', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_recipient_id: p.recipientId,
          p_title: p.title, p_body: p.body ?? null, p_record_type: ctx.recordType, p_record_id: ctx.recordId,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      default:
        return { status: 'error', message: `Tipo de ação desconhecido: ${step.actionType}` }
    }
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npx vitest run tests/integration/automation-engine-execute-action.test.ts`
Expected: PASS (5 testes).

- [ ] **Step 5: Commit**

```bash
git add src/server/automation-engine.ts tests/integration/automation-engine-execute-action.test.ts
git commit -m "feat: loadAutomationRecord e executeAction no motor de automação

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 19: `automation-engine.ts` — `processAutomationJob`

**Files:**
- Modify: `src/server/automation-engine.ts`
- Create: `tests/integration/automation-engine-process-job.test.ts`

**Interfaces:**
- Consumes: `validateAutomationGraph`-shaped `graph`, `walkGraph` (Task 4), `loadAutomationRecord`/`executeAction` (Task 18), tabelas `automations`/`automation_jobs`/`automation_runs`.
- Produces: `processAutomationJob(supabase, job: AutomationJobRow): Promise<{ status: AutomationRunStatus }>` — processa **um** job: guarda de profundidade (`depth > 5` → `blocked_depth`), guarda de dedup (já rodou com sucesso nesse `root_event_id` → `skipped_duplicate`), carrega automação + registro, percorre o grafo, executa cada ação em sequência (uma ação que falha não impede as seguintes de tentar — cada uma registra seu próprio resultado no `path`), grava `automation_runs` e atualiza `run_count`/`last_run_at`/`last_error` da automação. Consumido por: `processAutomationTickWithClient` (Task 20).

- [ ] **Step 1: Escrever os testes (falhando)**

Criar `tests/integration/automation-engine-process-job.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { processAutomationJob } from '@/server/automation-engine'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

async function insertJob(orgId: string, automationId: string, recordId: string, overrides: Record<string, unknown> = {}) {
  const { data } = await admin.from('automation_jobs').insert({
    organization_id: orgId, automation_id: automationId, record_type: 'lead', record_id: recordId,
    root_event_id: crypto.randomUUID(), ...overrides,
  }).select().single()
  return data!
}

describe('processAutomationJob', () => {
  it('percorre o grafo e executa a ação, gravando automation_runs e o contador da automação', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ A', org_slug: `pj-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: { title: 'Ligar', type: 'call', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A1', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id)
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('success')

    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toHaveLength(1)

    const { data: runs } = await admin.from('automation_runs').select('*').eq('job_id', job.id)
    expect(runs).toHaveLength(1)
    expect(runs![0].status).toBe('success')
    expect(runs![0].path).toHaveLength(1)

    const { data: automationAfter } = await admin.from('automations').select('run_count, last_run_at').eq('id', automation!.id).single()
    expect(automationAfter!.run_count).toBe(1)
    expect(automationAfter!.last_run_at).not.toBeNull()
  })

  it('job com depth acima do limite não executa e é marcado blocked_depth', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ B', org_slug: `pj-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: { title: 'X', type: 'call', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A2', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id, { depth: 6 })
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('blocked_depth')
    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toEqual([])
  })

  it('segunda execução do mesmo (automation_id, record_id, root_event_id) é skipped_duplicate', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ C', org_slug: `pj-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: { title: 'X', type: 'call', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A3', trigger_type: 'lead_created', graph,
    }).select().single()

    const rootEventId = crypto.randomUUID()
    const job1 = await insertJob(orgId, automation!.id, lead!.id, { root_event_id: rootEventId })
    await processAutomationJob(admin as never, job1)
    const job2 = await insertJob(orgId, automation!.id, lead!.id, { root_event_id: rootEventId })
    const result2 = await processAutomationJob(admin as never, job2)
    expect(result2.status).toBe('skipped_duplicate')

    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toHaveLength(1) // só a primeira execução criou tarefa
  })

  it('ação que falha registra status error no path e na automação, sem lançar', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-d-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-d-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ D', org_slug: `pj-d-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'add_tag', params: { tagId: crypto.randomUUID() } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A4', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id)
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('error')
    const { data: automationAfter } = await admin.from('automations').select('last_error').eq('id', automation!.id).single()
    expect(automationAfter!.last_error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npx vitest run tests/integration/automation-engine-process-job.test.ts`
Expected: FAIL — `processAutomationJob` não exportado.

- [ ] **Step 3: Adicionar a `src/server/automation-engine.ts`**

Adicionar ao final do arquivo:

```ts
import { walkGraph, type AutomationGraph } from '@/lib/automation-graph'

type AutomationJobRow = Database['public']['Tables']['automation_jobs']['Row']
type AutomationRunStatus = Database['public']['Enums']['automation_run_status']

const MAX_CASCADE_DEPTH = 5

async function recordRun(
  supabase: SupabaseClient<Database>, job: AutomationJobRow,
  status: AutomationRunStatus, path: unknown[], error: string | null = null,
) {
  await supabase.from('automation_runs').insert({
    organization_id: job.organization_id, automation_id: job.automation_id, job_id: job.id,
    record_type: job.record_type, record_id: job.record_id, root_event_id: job.root_event_id,
    status, path: path as never, error,
  })
}

export async function processAutomationJob(
  supabase: SupabaseClient<Database>, job: AutomationJobRow,
): Promise<{ status: AutomationRunStatus }> {
  if (job.depth > MAX_CASCADE_DEPTH) {
    await recordRun(supabase, job, 'blocked_depth', [])
    return { status: 'blocked_depth' }
  }

  const { data: alreadySucceeded } = await supabase
    .from('automation_runs')
    .select('id')
    .eq('automation_id', job.automation_id)
    .eq('record_id', job.record_id)
    .eq('root_event_id', job.root_event_id)
    .eq('status', 'success')
    .limit(1)
  if (alreadySucceeded && alreadySucceeded.length > 0) {
    await recordRun(supabase, job, 'skipped_duplicate', [])
    return { status: 'skipped_duplicate' }
  }

  const { data: automation } = await supabase.from('automations').select('*').eq('id', job.automation_id).maybeSingle()
  if (!automation || !automation.is_active) {
    await recordRun(supabase, job, 'error', [], 'Automação não existe mais ou está inativa.')
    return { status: 'error' }
  }

  const record = await loadAutomationRecord(supabase, job.record_type, job.record_id)
  if (!record) {
    await recordRun(supabase, job, 'error', [], 'Registro alvo não existe mais.')
    return { status: 'error' }
  }

  const steps = walkGraph(automation.graph as unknown as AutomationGraph, record)
  const ctx: ActionContext = {
    organizationId: job.organization_id, automationId: job.automation_id,
    recordType: job.record_type, recordId: job.record_id,
    rootEventId: job.root_event_id, depth: job.depth,
  }

  const path: { node_id: string; action_type: string; result: 'success' | 'error'; detail?: string }[] = []
  for (const step of steps) {
    const result = await executeAction(supabase, ctx, step)
    path.push(
      result.status === 'success'
        ? { node_id: step.nodeId, action_type: step.actionType, result: 'success' }
        : { node_id: step.nodeId, action_type: step.actionType, result: 'error', detail: result.message }
    )
  }

  const firstError = path.find((p) => p.result === 'error')?.detail ?? null
  const finalStatus: AutomationRunStatus = firstError ? 'error' : 'success'
  await recordRun(supabase, job, finalStatus, path, firstError)

  await supabase.from('automations').update({
    run_count: automation.run_count + 1,
    last_run_at: new Date().toISOString(),
    last_error: firstError,
  }).eq('id', automation.id)

  return { status: finalStatus }
}
```

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npx vitest run tests/integration/automation-engine-process-job.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add src/server/automation-engine.ts tests/integration/automation-engine-process-job.test.ts
git commit -m "feat: processAutomationJob — percurso do grafo, dedup, profundidade e histórico

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 20: `automation-engine.ts` — `processAutomationTickWithClient`

**Files:**
- Modify: `src/server/automation-engine.ts`
- Create: `tests/integration/automation-engine-tick.test.ts`

**Interfaces:**
- Consumes: `enqueueDealIdleJobs`/`enqueueTaskDueNotifications` (Task 17), `processAutomationJob` (Task 19), RPC `automation_create_alert` (Task 15).
- Produces: `processAutomationTickWithClient(supabase, options?: { batchSize?: number }): Promise<{ processed: number }>` — a função inteira que o endpoint da Task 21 chama. Enfileira `deal_idle`/`task_due`, puxa até `batchSize` (default 50) jobs `pending` com `run_after <= now()`, processa cada um; erro não tratado (não capturado por `executeAction`, ex.: grafo malformado) incrementa `attempts` e reagenda com backoff de 2 minutos até 3 tentativas, na 3ª vira `failed` e alerta `created_by` da automação via `automation_create_alert` (`p_type: 'automation_failed'`).

- [ ] **Step 1: Escrever os testes (falhando)**

Criar `tests/integration/automation-engine-tick.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { processAutomationTickWithClient } from '@/server/automation-engine'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('processAutomationTickWithClient', () => {
  it('processa um job pendente de ponta a ponta e marca done', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`tick-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tick-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tick A', org_slug: `tick-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_alert', params: { recipientId: user.id, title: 'Oi' } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Tick', trigger_type: 'lead_created', graph, created_by: user.id,
    }).select().single()
    const { data: job } = await admin.from('automation_jobs').insert({
      organization_id: orgId, automation_id: automation!.id, record_type: 'lead', record_id: lead!.id,
      root_event_id: crypto.randomUUID(),
    }).select().single()

    const result = await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    expect(result.processed).toBeGreaterThanOrEqual(1)

    const { data: jobAfter } = await admin.from('automation_jobs').select('status').eq('id', job!.id).single()
    expect(jobAfter!.status).toBe('done')
    const { data: notifications } = await admin.from('notifications').select('id').eq('recipient_id', user.id).eq('type', 'automation_alert')
    expect(notifications!.length).toBeGreaterThanOrEqual(1)
  })

  it('erro não tratado (grafo malformado) faz backoff 2x e falha na 3ª tentativa, alertando quem criou', async () => {
    const suffix = Date.now()
    const creator = await createConfirmedUser(`tick-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tick-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tick B', org_slug: `tick-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    // grafo sem "edges" — walkGraph lança TypeError ao tentar `.filter` em undefined, simulando um
    // erro não tratado fora do controle de executeAction.
    const { data: automation } = await admin.from('automations').insert({
      organization_id: orgId, name: 'Quebrada', trigger_type: 'lead_created',
      graph: { nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }] }, created_by: creator.id,
    }).select().single()
    const { data: job } = await admin.from('automation_jobs').insert({
      organization_id: orgId, automation_id: automation!.id, record_type: 'lead', record_id: lead!.id,
      root_event_id: crypto.randomUUID(),
    }).select().single()

    await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    let { data: jobAfter } = await admin.from('automation_jobs').select('status, attempts, run_after').eq('id', job!.id).single()
    expect(jobAfter!.status).toBe('pending')
    expect(jobAfter!.attempts).toBe(1)

    // acelera o backoff pra não esperar 2 minutos reais entre tentativas.
    await admin.from('automation_jobs').update({ run_after: new Date().toISOString() }).eq('id', job!.id)
    await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    ;({ data: jobAfter } = await admin.from('automation_jobs').select('status, attempts, run_after').eq('id', job!.id).single())
    expect(jobAfter!.status).toBe('pending')
    expect(jobAfter!.attempts).toBe(2)

    await admin.from('automation_jobs').update({ run_after: new Date().toISOString() }).eq('id', job!.id)
    await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    ;({ data: jobAfter } = await admin.from('automation_jobs').select('status, attempts').eq('id', job!.id).single())
    expect(jobAfter!.status).toBe('failed')
    expect(jobAfter!.attempts).toBe(3)

    const { data: alert } = await admin.from('notifications').select('*').eq('recipient_id', creator.id).eq('type', 'automation_failed')
    expect(alert!.length).toBeGreaterThanOrEqual(1)
  })
})
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npx vitest run tests/integration/automation-engine-tick.test.ts`
Expected: FAIL — `processAutomationTickWithClient` não exportado.

- [ ] **Step 3: Adicionar a `src/server/automation-engine.ts`**

Adicionar ao final do arquivo:

```ts
export async function processAutomationTickWithClient(
  supabase: SupabaseClient<Database>, options: { batchSize?: number } = {},
): Promise<{ processed: number }> {
  const batchSize = options.batchSize ?? 50

  await enqueueDealIdleJobs(supabase)
  await enqueueTaskDueNotifications(supabase)

  const { data: jobs } = await supabase
    .from('automation_jobs')
    .select('*')
    .eq('status', 'pending')
    .lte('run_after', new Date().toISOString())
    .order('created_at', { ascending: true })
    .limit(batchSize)

  let processed = 0
  for (const job of jobs ?? []) {
    await supabase.from('automation_jobs').update({ status: 'running' }).eq('id', job.id)
    try {
      const result = await processAutomationJob(supabase, job)
      const terminalStatus = result.status === 'success' || result.status === 'error' ? 'done' : result.status
      await supabase.from('automation_jobs').update({ status: terminalStatus as never }).eq('id', job.id)
    } catch {
      const attempts = job.attempts + 1
      if (attempts < 3) {
        await supabase.from('automation_jobs').update({
          status: 'pending', attempts, run_after: new Date(Date.now() + 2 * 60_000).toISOString(),
        }).eq('id', job.id)
      } else {
        await supabase.from('automation_jobs').update({ status: 'failed', attempts }).eq('id', job.id)
        const { data: automation } = await supabase.from('automations').select('created_by').eq('id', job.automation_id).maybeSingle()
        if (automation?.created_by) {
          await supabase.rpc('automation_create_alert', {
            p_organization_id: job.organization_id, p_automation_id: job.automation_id, p_recipient_id: automation.created_by,
            p_title: 'Uma automação falhou repetidamente', p_type: 'automation_failed',
          })
        }
      }
    }
    processed++
  }

  return { processed }
}
```

- [ ] **Step 4: Rodar os testes e confirmar que passam**

Run: `npx vitest run tests/integration/automation-engine-tick.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add src/server/automation-engine.ts tests/integration/automation-engine-tick.test.ts
git commit -m "feat: processAutomationTickWithClient — lote, backoff e alerta de falha

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 21: `POST /api/automations/tick`

**Files:**
- Create: `src/app/api/automations/tick/route.ts`
- Create: `tests/integration/automations-tick-route.test.ts`
- Modify: `.env.local` (adicionar `AUTOMATION_CRON_SECRET`) e `.env.example` se existir um

**Interfaces:**
- Consumes: `createAdminClient` (`src/lib/supabase/admin.ts`), `processAutomationTickWithClient` (Task 20).
- Produces: handler `POST` que valida o header `x-automation-secret` contra `process.env.AUTOMATION_CRON_SECRET` (401 sem bater) e devolve `{ processed: number }`.

- [ ] **Step 1: Gerar e adicionar o secret ao `.env.local`**

Gerar um valor aleatório (ex.: `openssl rand -hex 32` ou equivalente) e adicionar a `.env.local`:

```
AUTOMATION_CRON_SECRET=<valor gerado>
```

Se existir `.env.example` no projeto, adicionar lá também `AUTOMATION_CRON_SECRET=` (sem valor).

- [ ] **Step 2: Escrever o teste (falhando)**

Criar `tests/integration/automations-tick-route.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { POST } from '@/app/api/automations/tick/route'

describe('POST /api/automations/tick', () => {
  it('devolve 401 sem o header x-automation-secret correto', async () => {
    const request = new Request('http://localhost/api/automations/tick', {
      method: 'POST', headers: { 'x-automation-secret': 'errado' },
    })
    const response = await POST(request)
    expect(response.status).toBe(401)
  })

  it('devolve 401 sem nenhum header', async () => {
    const request = new Request('http://localhost/api/automations/tick', { method: 'POST' })
    const response = await POST(request)
    expect(response.status).toBe(401)
  })

  it('processa o tick e devolve 200 com { processed } quando o secret bate', async () => {
    const request = new Request('http://localhost/api/automations/tick', {
      method: 'POST', headers: { 'x-automation-secret': process.env.AUTOMATION_CRON_SECRET! },
    })
    const response = await POST(request)
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(typeof body.processed).toBe('number')
  })
})
```

- [ ] **Step 3: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/integration/automations-tick-route.test.ts`
Expected: FAIL — `Cannot find module '@/app/api/automations/tick/route'`.

- [ ] **Step 4: Implementar `src/app/api/automations/tick/route.ts`**

```ts
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { processAutomationTickWithClient } from '@/server/automation-engine'

export async function POST(request: Request) {
  const secret = request.headers.get('x-automation-secret')
  if (!secret || secret !== process.env.AUTOMATION_CRON_SECRET) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  const supabase = createAdminClient()
  const result = await processAutomationTickWithClient(supabase)
  return NextResponse.json(result)
}
```

- [ ] **Step 5: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/integration/automations-tick-route.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 6: Commit**

```bash
git add src/app/api/automations/tick/route.ts tests/integration/automations-tick-route.test.ts
git commit -m "feat: endpoint POST /api/automations/tick chamado pelo cron

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

(`.env.local` não é commitado — confirme que está no `.gitignore`, como as demais chaves do Supabase.)

---

## Task 22: Migration — agendamento do cron (`pg_cron` + `pg_net`)

**Files:**
- Create: `supabase/migrations/20260901011400_automation_cron.sql`

**Interfaces:**
- Consumes: extensões `pg_cron`/`pg_net` do Supabase.
- Produces: job `cron.schedule('automation-tick', '* * * * *', ...)` que chama `POST /api/automations/tick` (Task 21) a cada minuto via `net.http_post`, usando duas configurações de banco (`app.settings.automation_tick_url`/`app.settings.automation_tick_secret`) que só existem depois do deploy — ver Step 4.

**Nota de escopo:** este projeto ainda não tem deploy público (ver README) — não há URL real pra apontar agora. A migration cria o job apontando pra uma configuração que só é preenchida no deploy; até lá, o cron roda a cada minuto e falha silenciosamente (erro fica em `cron.job_run_details`, sem afetar o resto do app), exatamente como aconteceria com qualquer cron apontando pra uma env var ainda não setada. Os testes desta fase já cobrem o motor inteiro chamando `processAutomationTickWithClient`/`POST` diretamente (Tasks 17-21) — não dependem deste agendamento.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260901011400_automation_cron.sql`:

```sql
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'automation-tick',
  '* * * * *',
  $$
  select net.http_post(
    url := current_setting('app.settings.automation_tick_url', true),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-automation-secret', current_setting('app.settings.automation_tick_secret', true)
    )
  );
  $$
);
```

- [ ] **Step 2: Aplicar a migration**

`mcp__supabase__apply_migration` com `name: "20260901011400_automation_cron"`.

- [ ] **Step 3: Verificar que o job foi agendado**

Via `mcp__supabase__execute_sql`:

```sql
select jobname, schedule, active from cron.job where jobname = 'automation-tick';
```

Expected: 1 linha, `active = true`, `schedule = '* * * * *'`.

- [ ] **Step 4: Documentar a configuração pós-deploy (não executável agora)**

Adicionar ao README, na seção de deploy (ou criar uma se não existir), o comando que o operador roda **uma vez**, contra o projeto Supabase, depois do primeiro deploy em produção:

```sql
alter database postgres set app.settings.automation_tick_url = 'https://<seu-dominio>/api/automations/tick';
alter database postgres set app.settings.automation_tick_secret = '<mesmo valor de AUTOMATION_CRON_SECRET no .env de produção>';
```

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20260901011400_automation_cron.sql README.md
git commit -m "feat: agenda pg_cron para chamar /api/automations/tick a cada minuto

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 23: `src/server/automations.ts` + `automations.actions.ts` — CRUD

**Files:**
- Create: `src/server/automations.ts`
- Create: `src/server/automations.actions.ts`
- Create: `tests/integration/automations-crud.test.ts`

**Interfaces:**
- Consumes: `validateAutomationGraph` (Task 4), tabela `automations` (Task 1), `automation_runs` (Task 2).
- Produces: `createAutomationWithClient`, `updateAutomationWithClient`, `toggleAutomationActiveWithClient`, `deleteAutomationWithClient`, `listAutomationsForOrgWithClient`, `getAutomationWithClient`, `listAutomationRunsWithClient` em `automations.ts`; Server Actions homônimas (`createAutomation`, `updateAutomation`, `toggleAutomationActive`, `deleteAutomation`, `listAutomationRuns`) em `automations.actions.ts`. Consumido por: `trigger-picker-dialog.tsx`/`automation-editor.tsx` (Tasks 25-26), `automation-card.tsx`/`/automations/page.tsx` (Task 28), `automation-history-tab.tsx` (Task 29).

- [ ] **Step 1: Escrever os testes (falhando)**

Criar `tests/integration/automations-crud.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createAutomationWithClient, updateAutomationWithClient, toggleAutomationActiveWithClient,
  deleteAutomationWithClient, listAutomationsForOrgWithClient, getAutomationWithClient,
} from '@/server/automations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

const VALID_GRAPH = {
  nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }],
  edges: [],
}
const INVALID_GRAPH = { nodes: [], edges: [] } // sem nó de gatilho

describe('automations CRUD', () => {
  it('cria com grafo válido e rejeita grafo inválido com mensagem legível', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`crud-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`crud-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CRUD A', org_slug: `crud-a-${suffix}` })
    const orgId = (org as { id: string }).id

    const created = await createAutomationWithClient(client as never, orgId, {
      name: 'Minha automação', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user.id,
    })
    expect(created.name).toBe('Minha automação')
    expect(created.is_active).toBe(true)

    await expect(
      createAutomationWithClient(client as never, orgId, {
        name: 'Quebrada', triggerType: 'lead_created', triggerConfig: {}, graph: INVALID_GRAPH, createdBy: user.id,
      })
    ).rejects.toThrow(/gatilho/)
  })

  it('atualiza, ativa/inativa e exclui', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`crud-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`crud-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CRUD B', org_slug: `crud-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const created = await createAutomationWithClient(client as never, orgId, {
      name: 'A', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user.id,
    })

    const updated = await updateAutomationWithClient(client as never, created.id, { name: 'A renomeada' })
    expect(updated.name).toBe('A renomeada')

    const toggled = await toggleAutomationActiveWithClient(client as never, created.id, false)
    expect(toggled.is_active).toBe(false)

    await deleteAutomationWithClient(client as never, created.id)
    const list = await listAutomationsForOrgWithClient(client as never, orgId)
    expect(list.find((a) => a.id === created.id)).toBeUndefined()
  })

  it('listAutomationsForOrgWithClient e getAutomationWithClient respeitam RLS cross-org', async () => {
    const suffix = Date.now()
    const user1 = await createConfirmedUser(`crud-c1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`crud-c1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`crud-c2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`crud-c2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'CRUD C1', org_slug: `crud-c1-${suffix}` })
    await client2.rpc('create_organization', { org_name: 'CRUD C2', org_slug: `crud-c2-${suffix}` })
    const created = await createAutomationWithClient(client1 as never, (org1 as { id: string }).id, {
      name: 'Só de C1', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user1.id,
    })

    const seenByOther = await getAutomationWithClient(client2 as never, created.id)
    expect(seenByOther).toBeNull()
  })
})
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npx vitest run tests/integration/automations-crud.test.ts`
Expected: FAIL — `Cannot find module '@/server/automations'`.

- [ ] **Step 3: Implementar `src/server/automations.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { validateAutomationGraph, type AutomationGraph, type AutomationTriggerType } from '@/lib/automation-graph'

export type AutomationRow = Database['public']['Tables']['automations']['Row']
export type AutomationRunRow = Database['public']['Tables']['automation_runs']['Row']

export type CreateAutomationInput = {
  name: string
  description?: string
  triggerType: AutomationTriggerType
  triggerConfig: Record<string, unknown>
  graph: AutomationGraph
  createdBy: string
}

function assertValidGraph(graph: AutomationGraph) {
  const result = validateAutomationGraph(graph)
  if (!result.valid) throw new Error(result.errors.join(' '))
}

export async function createAutomationWithClient(
  supabase: SupabaseClient<Database>, organizationId: string, input: CreateAutomationInput,
): Promise<AutomationRow> {
  assertValidGraph(input.graph)

  const { data, error } = await supabase
    .from('automations')
    .insert({
      organization_id: organizationId, name: input.name, description: input.description ?? null,
      trigger_type: input.triggerType, trigger_config: input.triggerConfig as never,
      graph: input.graph as never, created_by: input.createdBy,
    })
    .select()
    .single()
  if (error) throw new Error('Não foi possível criar a automação.')
  return data
}

export async function updateAutomationWithClient(
  supabase: SupabaseClient<Database>, automationId: string,
  input: Partial<{ name: string; description: string | null; graph: AutomationGraph }>,
): Promise<AutomationRow> {
  if (input.graph) assertValidGraph(input.graph)

  const { data, error } = await supabase
    .from('automations')
    .update({ ...input, graph: input.graph as never, updated_at: new Date().toISOString() })
    .eq('id', automationId)
    .select()
    .single()
  if (error) throw new Error('Não foi possível atualizar a automação.')
  return data
}

export async function toggleAutomationActiveWithClient(
  supabase: SupabaseClient<Database>, automationId: string, isActive: boolean,
): Promise<AutomationRow> {
  const { data, error } = await supabase
    .from('automations').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('id', automationId).select().single()
  if (error) throw new Error('Não foi possível alterar o status da automação.')
  return data
}

export async function deleteAutomationWithClient(supabase: SupabaseClient<Database>, automationId: string): Promise<void> {
  const { error } = await supabase.from('automations').delete().eq('id', automationId)
  if (error) throw new Error('Não foi possível excluir a automação.')
}

export async function listAutomationsForOrgWithClient(
  supabase: SupabaseClient<Database>, organizationId: string,
): Promise<AutomationRow[]> {
  const { data, error } = await supabase
    .from('automations').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false })
  if (error) throw new Error('Não foi possível carregar as automações.')
  return data ?? []
}

export async function getAutomationWithClient(
  supabase: SupabaseClient<Database>, automationId: string,
): Promise<AutomationRow | null> {
  const { data, error } = await supabase.from('automations').select('*').eq('id', automationId).maybeSingle()
  if (error) throw new Error('Não foi possível carregar a automação.')
  return data
}

export async function listAutomationRunsWithClient(
  supabase: SupabaseClient<Database>, automationId: string, limit = 20,
): Promise<AutomationRunRow[]> {
  const { data, error } = await supabase
    .from('automation_runs').select('*').eq('automation_id', automationId).order('created_at', { ascending: false }).limit(limit)
  if (error) throw new Error('Não foi possível carregar o histórico de execução.')
  return data ?? []
}
```

- [ ] **Step 4: Implementar `src/server/automations.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createAutomationWithClient, updateAutomationWithClient, toggleAutomationActiveWithClient,
  deleteAutomationWithClient, listAutomationRunsWithClient,
  type AutomationRow, type AutomationRunRow, type CreateAutomationInput,
} from './automations'
import type { AutomationGraph } from '@/lib/automation-graph'
import type { ActionResult } from './action-result'

export async function createAutomation(
  organizationId: string, input: Omit<CreateAutomationInput, 'createdBy'>,
): Promise<ActionResult<AutomationRow>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, message: 'Sessão expirada. Entre novamente.' }
    const data = await createAutomationWithClient(supabase, organizationId, { ...input, createdBy: user.id })
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateAutomation(
  automationId: string, input: Partial<{ name: string; description: string | null; graph: AutomationGraph }>,
): Promise<ActionResult<AutomationRow>> {
  try {
    const supabase = await createClient()
    const data = await updateAutomationWithClient(supabase, automationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function toggleAutomationActive(automationId: string, isActive: boolean): Promise<ActionResult<AutomationRow>> {
  try {
    const supabase = await createClient()
    const data = await toggleAutomationActiveWithClient(supabase, automationId, isActive)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteAutomation(automationId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteAutomationWithClient(supabase, automationId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function listAutomationRuns(automationId: string, limit?: number): Promise<ActionResult<AutomationRunRow[]>> {
  try {
    const supabase = await createClient()
    const data = await listAutomationRunsWithClient(supabase, automationId, limit)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar os testes e confirmar que passam**

Run: `npx vitest run tests/integration/automations-crud.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 6: Commit**

```bash
git add src/server/automations.ts src/server/automations.actions.ts tests/integration/automations-crud.test.ts
git commit -m "feat: CRUD de automações com validação de grafo

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 24: `src/server/notifications.ts` + `notifications.actions.ts`

**Files:**
- Create: `src/server/notifications.ts`
- Create: `src/server/notifications.actions.ts`
- Create: `tests/integration/notifications-server.test.ts`

**Interfaces:**
- Consumes: tabela `notifications` (Task 3) — a RLS já restringe a leitura/escrita ao próprio `recipient_id = auth.uid()`, então nenhuma função aqui precisa receber o `userId` explicitamente.
- Produces: `listNotificationsForUserWithClient(supabase, { limit, onlyUnread }?)`, `markNotificationReadWithClient(supabase, id)`, `markAllNotificationsReadWithClient(supabase)` em `notifications.ts`; Server Actions homônimas em `notifications.actions.ts`. Consumido por: `header.tsx` (Task 30), `/notifications/page.tsx` (Task 31).

- [ ] **Step 1: Escrever os testes (falhando)**

Criar `tests/integration/notifications-server.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  listNotificationsForUserWithClient, markNotificationReadWithClient, markAllNotificationsReadWithClient,
} from '@/server/notifications'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('notifications server', () => {
  it('lista só as próprias notificações, com filtro onlyUnread', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`notif-srv-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`notif-srv-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Notif Srv A', org_slug: `notif-srv-a-${suffix}` })
    const orgId = (org as { id: string }).id
    await admin.from('notifications').insert([
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'Lida', is_read: true },
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'Não lida' },
    ])

    const all = await listNotificationsForUserWithClient(client as never)
    expect(all).toHaveLength(2)

    const onlyUnread = await listNotificationsForUserWithClient(client as never, { onlyUnread: true })
    expect(onlyUnread).toHaveLength(1)
    expect(onlyUnread[0].title).toBe('Não lida')
  })

  it('marca uma e depois todas como lidas', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`notif-srv-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`notif-srv-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Notif Srv B', org_slug: `notif-srv-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: notifs } = await admin.from('notifications').insert([
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'N1' },
      { organization_id: orgId, recipient_id: user.id, type: 'task_due', title: 'N2' },
    ]).select()

    await markNotificationReadWithClient(client as never, notifs![0].id)
    const afterOne = await listNotificationsForUserWithClient(client as never, { onlyUnread: true })
    expect(afterOne).toHaveLength(1)

    await markAllNotificationsReadWithClient(client as never)
    const afterAll = await listNotificationsForUserWithClient(client as never, { onlyUnread: true })
    expect(afterAll).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Rodar os testes e confirmar que falham**

Run: `npx vitest run tests/integration/notifications-server.test.ts`
Expected: FAIL — `Cannot find module '@/server/notifications'`.

- [ ] **Step 3: Implementar `src/server/notifications.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type NotificationRow = Database['public']['Tables']['notifications']['Row']

export async function listNotificationsForUserWithClient(
  supabase: SupabaseClient<Database>, options: { limit?: number; onlyUnread?: boolean } = {},
): Promise<NotificationRow[]> {
  let query = supabase.from('notifications').select('*').order('created_at', { ascending: false })
  if (options.onlyUnread) query = query.eq('is_read', false)
  if (options.limit) query = query.limit(options.limit)
  const { data, error } = await query
  if (error) throw new Error('Não foi possível carregar as notificações.')
  return data ?? []
}

export async function markNotificationReadWithClient(supabase: SupabaseClient<Database>, id: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id)
  if (error) throw new Error('Não foi possível marcar a notificação como lida.')
}

export async function markAllNotificationsReadWithClient(supabase: SupabaseClient<Database>): Promise<void> {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('is_read', false)
  if (error) throw new Error('Não foi possível marcar as notificações como lidas.')
}
```

- [ ] **Step 4: Implementar `src/server/notifications.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import {
  listNotificationsForUserWithClient, markNotificationReadWithClient, markAllNotificationsReadWithClient,
  type NotificationRow,
} from './notifications'
import type { ActionResult } from './action-result'

export async function listNotificationsForUser(
  options?: { limit?: number; onlyUnread?: boolean },
): Promise<ActionResult<NotificationRow[]>> {
  try {
    const supabase = await createClient()
    const data = await listNotificationsForUserWithClient(supabase, options)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function markNotificationRead(id: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await markNotificationReadWithClient(supabase, id)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function markAllNotificationsRead(): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await markAllNotificationsReadWithClient(supabase)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar os testes e confirmar que passam**

Run: `npx vitest run tests/integration/notifications-server.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 6: Commit**

```bash
git add src/server/notifications.ts src/server/notifications.actions.ts tests/integration/notifications-server.test.ts
git commit -m "feat: leitura e marcação de notificações

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 25: Rótulos de apresentação + `@xyflow/react` + `trigger-picker-dialog.tsx` + `/automations/new`

**Files:**
- Modify: `src/lib/automation-graph.ts` (adicionar rótulos)
- Create: `src/components/automations/trigger-picker-dialog.tsx`
- Create: `src/components/automations/new-automation-client.tsx`
- Create: `src/app/(app)/automations/new/page.tsx`
- Create: `tests/unit/automation-labels.test.ts`
- Create: `tests/unit/trigger-picker-dialog.test.tsx`
- Modify: `package.json`/`package-lock.json` (nova dependência)

**Interfaces:**
- Consumes: `createAutomation` (Task 23).
- Produces: `AUTOMATION_TRIGGER_LABELS: Record<AutomationTriggerType, string>`, `AUTOMATION_ACTION_LABELS: Record<AutomationActionType, string>`, `CONDITION_OPERATOR_LABELS: Record<ConditionOperator, string>` em `src/lib/automation-graph.ts`; componente `<TriggerPickerDialog>` (escolhe `triggerType` + preenche `triggerConfig` mínimo, ex.: `idle_days` para `deal_idle`) → cria a automação com um grafo mínimo (só o nó de gatilho) e navega pro editor. Consumido por: `/automations/page.tsx` (Task 28), `automation-editor.tsx` (Task 26).

- [ ] **Step 1: Instalar a dependência**

Run: `npm install @xyflow/react`
Expected: `package.json`/`package-lock.json` atualizados, sem erros de peer dependency (React 19 já é suportado pela versão atual do pacote).

- [ ] **Step 2: Escrever o teste de rótulos (falhando)**

Criar `tests/unit/automation-labels.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { AUTOMATION_TRIGGER_LABELS, AUTOMATION_ACTION_LABELS, CONDITION_OPERATOR_LABELS } from '@/lib/automation-graph'

describe('rótulos de automação', () => {
  it('tem um rótulo em português para os 9 gatilhos do catálogo', () => {
    expect(Object.keys(AUTOMATION_TRIGGER_LABELS)).toHaveLength(9)
    expect(AUTOMATION_TRIGGER_LABELS.deal_won).toBe('Negócio ganho')
    expect(AUTOMATION_TRIGGER_LABELS.deal_idle).toBe('Negócio parado')
  })

  it('tem um rótulo em português para as 9 ações do catálogo', () => {
    expect(Object.keys(AUTOMATION_ACTION_LABELS)).toHaveLength(9)
    expect(AUTOMATION_ACTION_LABELS.create_task).toBe('Criar tarefa')
    expect(AUTOMATION_ACTION_LABELS.reassign).toBe('Alterar responsável')
  })

  it('tem um rótulo em português para os 10 operadores de condição', () => {
    expect(Object.keys(CONDITION_OPERATOR_LABELS)).toHaveLength(10)
    expect(CONDITION_OPERATOR_LABELS.gt).toBe('maior que')
  })
})
```

- [ ] **Step 3: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/automation-labels.test.ts`
Expected: FAIL — os três exports não existem.

- [ ] **Step 4: Acrescentar os rótulos a `src/lib/automation-graph.ts`**

Adicionar ao final do arquivo:

```ts
export const AUTOMATION_TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  lead_created: 'Lead criado',
  deal_created: 'Negócio criado',
  deal_stage_changed: 'Negócio mudou de etapa',
  deal_won: 'Negócio ganho',
  deal_lost: 'Negócio perdido',
  tag_added: 'Tag adicionada',
  field_changed: 'Campo alterado',
  task_completed: 'Tarefa concluída',
  deal_idle: 'Negócio parado',
}

export const AUTOMATION_ACTION_LABELS: Record<AutomationActionType, string> = {
  create_task: 'Criar tarefa',
  reassign: 'Alterar responsável',
  move_stage: 'Mover etapa',
  add_tag: 'Adicionar tag',
  remove_tag: 'Remover tag',
  update_field: 'Atualizar campo',
  create_deal: 'Criar negócio',
  log_activity: 'Registrar atividade',
  create_alert: 'Criar alerta',
}

export const CONDITION_OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: 'é igual a',
  not_equals: 'é diferente de',
  gt: 'maior que',
  lt: 'menor que',
  gte: 'maior ou igual a',
  lte: 'menor ou igual a',
  between: 'entre',
  contains: 'contém',
  is_empty: 'está vazio',
  is_not_empty: 'não está vazio',
}
```

(`AutomationTriggerType` já existe desde a Task 4 — não precisa declarar de novo aqui.)

- [ ] **Step 5: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/automation-labels.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 6: Escrever o teste do diálogo (falhando)**

Criar `tests/unit/trigger-picker-dialog.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { TriggerPickerDialog } from '@/components/automations/trigger-picker-dialog'

describe('<TriggerPickerDialog>', () => {
  it('lista os 9 gatilhos e mostra o campo idle_days só quando "Negócio parado" está selecionado', () => {
    render(<TriggerPickerDialog open onOpenChange={() => {}} onCreate={vi.fn()} />)
    expect(screen.getByRole('option', { name: 'Negócio ganho' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/dias parado/i)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/gatilho/i), { target: { value: 'deal_idle' } })
    expect(screen.getByLabelText(/dias parado/i)).toBeInTheDocument()
  })

  it('chama onCreate com nome, triggerType e triggerConfig preenchidos', async () => {
    const onCreate = vi.fn().mockResolvedValue({ ok: true, id: 'new-id' })
    render(<TriggerPickerDialog open onOpenChange={() => {}} onCreate={onCreate} />)
    fireEvent.change(screen.getByLabelText(/nome/i), { target: { value: 'Minha automação' } })
    fireEvent.change(screen.getByLabelText(/gatilho/i), { target: { value: 'lead_created' } })
    fireEvent.click(screen.getByRole('button', { name: /criar/i }))
    await Promise.resolve()
    expect(onCreate).toHaveBeenCalledWith({ name: 'Minha automação', triggerType: 'lead_created', triggerConfig: {} })
  })
})
```

- [ ] **Step 7: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/trigger-picker-dialog.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 8: Implementar `trigger-picker-dialog.tsx` e a rota `/automations/new`**

Criar `src/components/automations/trigger-picker-dialog.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { AUTOMATION_TRIGGER_LABELS, type AutomationTriggerType } from '@/lib/automation-graph'

const TRIGGER_ORDER: AutomationTriggerType[] = [
  'lead_created', 'deal_created', 'deal_stage_changed', 'deal_won', 'deal_lost',
  'tag_added', 'field_changed', 'task_completed', 'deal_idle',
]

export function TriggerPickerDialog({
  open, onOpenChange, onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreate: (input: {
    name: string; triggerType: AutomationTriggerType; triggerConfig: Record<string, unknown>
  }) => Promise<{ ok: true; id: string } | { ok: false; message: string }>
}) {
  const [name, setName] = useState('')
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('lead_created')
  const [idleDays, setIdleDays] = useState(7)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) { setError('Dê um nome pra automação.'); return }
    setSubmitting(true)
    const triggerConfig = triggerType === 'deal_idle' ? { idle_days: idleDays } : {}
    const result = await onCreate({ name: name.trim(), triggerType, triggerConfig })
    setSubmitting(false)
    if (!result.ok) { setError(result.message); return }
    setError('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nova automação</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="ap-name" className="block text-xs text-gray-500">Nome</label>
            <input
              id="ap-name" value={name} onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ap-trigger" className="block text-xs text-gray-500">Gatilho</label>
            <select
              id="ap-trigger" value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            >
              {TRIGGER_ORDER.map((t) => <option key={t} value={t}>{AUTOMATION_TRIGGER_LABELS[t]}</option>)}
            </select>
          </div>
          {triggerType === 'deal_idle' && (
            <div>
              <label htmlFor="ap-idle-days" className="block text-xs text-gray-500">Dias parado</label>
              <input
                id="ap-idle-days" type="number" min={1} value={idleDays}
                onChange={(e) => setIdleDays(Number(e.target.value))}
                className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
              />
            </div>
          )}
          {error && <p className="text-xs text-danger-600">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {submitting ? 'Criando…' : 'Criar'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
```

Criar `src/components/automations/new-automation-client.tsx` (Client — segue exatamente o padrão de
`LeadsPage` → `LeadsListClient`: `page.tsx` resolve `organizationId` no servidor via `memberships`
e passa como prop, o componente client nunca descobre a org sozinho):

```tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { TriggerPickerDialog } from '@/components/automations/trigger-picker-dialog'
import { createAutomation } from '@/server/automations.actions'
import type { AutomationTriggerType } from '@/lib/automation-graph'

const EMPTY_GRAPH = {
  nodes: [{ id: 'trigger', type: 'trigger', position: { x: 250, y: 50 }, data: {} }],
  edges: [],
}

export function NewAutomationClient({ organizationId }: { organizationId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(true)

  useEffect(() => {
    if (!open) router.push('/automations')
  }, [open, router])

  async function handleCreate(input: {
    name: string; triggerType: AutomationTriggerType; triggerConfig: Record<string, unknown>
  }) {
    const result = await createAutomation(organizationId, { ...input, graph: EMPTY_GRAPH })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.push(`/automations/${result.data.id}`)
    return { ok: true as const, id: result.data.id }
  }

  return <TriggerPickerDialog open={open} onOpenChange={setOpen} onCreate={handleCreate} />
}
```

Criar `src/app/(app)/automations/new/page.tsx` (Server — mesmo padrão de `leads/page.tsx`):

```tsx
import { createClient } from '@/lib/supabase/server'
import { NewAutomationClient } from '@/components/automations/new-automation-client'

export default async function NewAutomationPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()

  return <NewAutomationClient organizationId={membership!.organization_id} />
}
```

- [ ] **Step 9: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/trigger-picker-dialog.test.tsx`
Expected: PASS (2 testes).

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json src/lib/automation-graph.ts src/components/automations/trigger-picker-dialog.tsx src/components/automations/new-automation-client.tsx src/app/\(app\)/automations/new/page.tsx tests/unit/automation-labels.test.ts tests/unit/trigger-picker-dialog.test.tsx
git commit -m "feat: rótulos de automação, @xyflow/react e diálogo de escolha de gatilho

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 26: `node-config-dialog.tsx` — formulário de condição/ação

**Files:**
- Create: `src/components/automations/node-config-dialog.tsx`
- Create: `tests/unit/node-config-dialog.test.tsx`

**Interfaces:**
- Consumes: `AUTOMATION_ACTION_LABELS`, `CONDITION_OPERATOR_LABELS` (Task 25), tipos `AutomationNode`/`AutomationActionType`/`ConditionOperator` (Task 4).
- Produces: `<NodeConfigDialog node={AutomationNode} onClose={() => void} onSave={(data: Record<string, unknown>) => void}>`. Consumido por: `automation-editor.tsx` (Task 27).

**Nota de escopo:** os campos de parâmetro de ação (ex.: "ID da etapa", "ID da tag") pedem o UUID
diretamente — sem combobox buscando por nome entre etapas/tags/membros da organização. É uma
simplificação aceita: cobre a Fase 6 (o formulário funciona, os IDs existem nas outras telas do
CRM), e um combobox de busca fica como polimento de UX pra depois — mesma categoria de débito que a
Fase 5 aceitou para paginação da inbox.

- [ ] **Step 1: Escrever o teste (falhando)**

Criar `tests/unit/node-config-dialog.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { NodeConfigDialog } from '@/components/automations/node-config-dialog'
import type { AutomationNode } from '@/lib/automation-graph'

describe('<NodeConfigDialog>', () => {
  it('edita e salva um nó de condição', () => {
    const node: AutomationNode = {
      id: 'c1', type: 'condition', position: { x: 0, y: 0 },
      data: { field: '', operator: 'equals', value: '' },
    }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/campo/i), { target: { value: 'record.value' } })
    fireEvent.change(screen.getByLabelText(/operador/i), { target: { value: 'gt' } })
    fireEvent.change(screen.getByLabelText(/valor/i), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))

    expect(onSave).toHaveBeenCalledWith({ field: 'record.value', operator: 'gt', value: '5000' })
  })

  it('edita e salva um nó de ação, trocando o tipo de ação', () => {
    const node: AutomationNode = {
      id: 'a1', type: 'action', position: { x: 0, y: 0 },
      data: { actionType: 'create_task', params: {} },
    }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/^ação$/i), { target: { value: 'add_tag' } })
    fireEvent.change(screen.getByLabelText(/id da tag/i), { target: { value: 'tag-123' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))

    expect(onSave).toHaveBeenCalledWith({ actionType: 'add_tag', params: { tagId: 'tag-123' } })
  })

  it('chama onClose ao cancelar', () => {
    const node: AutomationNode = { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: {} } }
    const onClose = vi.fn()
    render(<NodeConfigDialog node={node} onClose={onClose} onSave={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }))
    expect(onClose).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/node-config-dialog.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `src/components/automations/node-config-dialog.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import {
  AUTOMATION_ACTION_LABELS, CONDITION_OPERATOR_LABELS,
  type AutomationNode, type AutomationActionType, type ConditionOperator,
} from '@/lib/automation-graph'

const ACTION_ORDER: AutomationActionType[] = [
  'create_task', 'reassign', 'move_stage', 'add_tag', 'remove_tag',
  'update_field', 'create_deal', 'log_activity', 'create_alert',
]
const OPERATOR_ORDER: ConditionOperator[] = [
  'equals', 'not_equals', 'gt', 'lt', 'gte', 'lte', 'between', 'contains', 'is_empty', 'is_not_empty',
]

function TextField({
  label, value, onChange, type = 'text',
}: { label: string; value: unknown; onChange: (value: string) => void; type?: string }) {
  return (
    <div>
      <label className="block text-xs text-gray-500">{label}</label>
      <input
        type={type} value={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
      />
    </div>
  )
}

function ActionParamsFields({
  actionType, params, onChange,
}: {
  actionType: AutomationActionType
  params: Record<string, unknown>
  onChange: (params: Record<string, unknown>) => void
}) {
  const set = (key: string, value: unknown) => onChange({ ...params, [key]: value })

  switch (actionType) {
    case 'create_task':
      return (
        <>
          <TextField label="Título" value={params.title} onChange={(v) => set('title', v)} />
          <TextField label="Prazo (dias)" type="number" value={params.dueInDays} onChange={(v) => set('dueInDays', Number(v))} />
        </>
      )
    case 'reassign':
      return <TextField label="ID do usuário fixo" value={params.userId} onChange={(v) => set('userId', v)} />
    case 'move_stage':
      return <TextField label="ID da etapa" value={params.stageId} onChange={(v) => set('stageId', v)} />
    case 'add_tag':
    case 'remove_tag':
      return <TextField label="ID da tag" value={params.tagId} onChange={(v) => set('tagId', v)} />
    case 'update_field':
      return (
        <>
          <TextField label="Chave (custom:<id>)" value={params.fieldKey} onChange={(v) => set('fieldKey', v)} />
          <TextField label="Valor" value={params.value} onChange={(v) => set('value', v)} />
        </>
      )
    case 'create_deal':
      return (
        <>
          <TextField label="Título do negócio" value={params.title} onChange={(v) => set('title', v)} />
          <TextField label="ID do pipeline" value={params.pipelineId} onChange={(v) => set('pipelineId', v)} />
          <TextField label="ID da etapa" value={params.stageId} onChange={(v) => set('stageId', v)} />
        </>
      )
    case 'log_activity':
      return <TextField label="Resultado" value={params.result} onChange={(v) => set('result', v)} />
    case 'create_alert':
      return (
        <>
          <TextField label="ID do destinatário" value={params.recipientId} onChange={(v) => set('recipientId', v)} />
          <TextField label="Título do alerta" value={params.title} onChange={(v) => set('title', v)} />
        </>
      )
    default:
      return null
  }
}

export function NodeConfigDialog({
  node, onClose, onSave,
}: {
  node: AutomationNode
  onClose: () => void
  onSave: (data: Record<string, unknown>) => void
}) {
  const [data, setData] = useState<Record<string, unknown>>(node.data as Record<string, unknown>)

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    onSave(data)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{node.type === 'condition' ? 'Configurar condição' : 'Configurar ação'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-3">
          {node.type === 'condition' && (
            <>
              <div>
                <label htmlFor="nc-field" className="block text-xs text-gray-500">Campo</label>
                <input
                  id="nc-field" value={String(data.field ?? '')}
                  onChange={(e) => setData({ ...data, field: e.target.value })}
                  placeholder="record.value ou custom:<id>"
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="nc-operator" className="block text-xs text-gray-500">Operador</label>
                <select
                  id="nc-operator" value={String(data.operator ?? 'equals')}
                  onChange={(e) => setData({ ...data, operator: e.target.value })}
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                >
                  {OPERATOR_ORDER.map((op) => <option key={op} value={op}>{CONDITION_OPERATOR_LABELS[op]}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="nc-value" className="block text-xs text-gray-500">Valor</label>
                <input
                  id="nc-value" value={String(data.value ?? '')}
                  onChange={(e) => setData({ ...data, value: e.target.value })}
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                />
              </div>
            </>
          )}
          {node.type === 'action' && (
            <>
              <div>
                <label htmlFor="nc-action-type" className="block text-xs text-gray-500">Ação</label>
                <select
                  id="nc-action-type" value={String((data as { actionType?: string }).actionType ?? 'create_task')}
                  onChange={(e) => setData({ ...data, actionType: e.target.value, params: {} })}
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                >
                  {ACTION_ORDER.map((a) => <option key={a} value={a}>{AUTOMATION_ACTION_LABELS[a]}</option>)}
                </select>
              </div>
              <ActionParamsFields
                actionType={((data as { actionType?: AutomationActionType }).actionType) ?? 'create_task'}
                params={(data as { params?: Record<string, unknown> }).params ?? {}}
                onChange={(params) => setData({ ...data, params })}
              />
            </>
          )}
          <DialogFooter>
            <button type="button" onClick={onClose} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm">Cancelar</button>
            <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">Salvar nó</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
```

(O rótulo do `<select id="nc-action-type">` é "Ação"; o `<label>` do campo "ID da tag" já é único no
form porque só um dos ramos do `switch` renderiza por vez — `getByLabelText(/^ação$/i)` no teste
evita colisão com "Configurar ação" do título do diálogo.)

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/node-config-dialog.test.tsx`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add src/components/automations/node-config-dialog.tsx tests/unit/node-config-dialog.test.tsx
git commit -m "feat: formulário de configuração de nó (condição/ação)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 27: `automation-editor.tsx` — canvas React Flow

**Files:**
- Create: `src/components/automations/automation-editor.tsx`
- Create: `tests/unit/automation-editor.test.tsx`

**Interfaces:**
- Consumes: `validateAutomationGraph`, `AUTOMATION_TRIGGER_LABELS`, `AUTOMATION_ACTION_LABELS` (Tasks 4/25), `<NodeConfigDialog>` (Task 26), `updateAutomation` (Task 23), `AutomationRow` (Task 23).
- Produces: `<AutomationEditor automation={AutomationRow}>` — canvas em tela cheia com paleta lateral ("+ Condição" / "+ Ação" / "Salvar"), nó de gatilho fixo (sem entrada), clique num nó abre o `<NodeConfigDialog>`, "Salvar" valida no cliente (bloqueia com mensagem se inválido) antes de chamar `updateAutomation`. Consumido por: `/automations/[id]/page.tsx` (Task 29).

- [ ] **Step 1: Escrever o teste (falhando)**

Criar `tests/unit/automation-editor.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AutomationEditor } from '@/components/automations/automation-editor'
import * as automationsActions from '@/server/automations.actions'
import type { AutomationRow } from '@/server/automations'

vi.mock('@/server/automations.actions', () => ({ updateAutomation: vi.fn() }))

function makeAutomation(graph: unknown): AutomationRow {
  return {
    id: 'auto-1', organization_id: 'org-1', name: 'Teste', description: null,
    trigger_type: 'lead_created', trigger_config: {}, graph, is_active: true,
    run_count: 0, last_run_at: null, last_error: null, created_by: 'user-1',
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  } as unknown as AutomationRow
}

describe('<AutomationEditor>', () => {
  beforeEach(() => vi.mocked(automationsActions.updateAutomation).mockReset())

  it('adicionar um nó de condição sem ligá-lo ao gatilho bloqueia o salvar com erro inline', async () => {
    const graph = { nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }
    render(<AutomationEditor automation={makeAutomation(graph)} />)

    fireEvent.click(screen.getByRole('button', { name: /\+ condição/i }))
    fireEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    await waitFor(() => expect(screen.getByText(/alcançável/i)).toBeInTheDocument())
    expect(automationsActions.updateAutomation).not.toHaveBeenCalled()
  })

  it('salva um grafo já válido chamando updateAutomation com o grafo atual', async () => {
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 100 }, data: { actionType: 'create_task', params: { title: 'X', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    vi.mocked(automationsActions.updateAutomation).mockResolvedValue({ ok: true, data: makeAutomation(graph) })
    render(<AutomationEditor automation={makeAutomation(graph)} />)

    fireEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    await waitFor(() => expect(automationsActions.updateAutomation).toHaveBeenCalledWith('auto-1', { graph }))
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/automation-editor.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `src/components/automations/automation-editor.tsx`**

```tsx
'use client'

import { useCallback, useState } from 'react'
import {
  ReactFlow, ReactFlowProvider, Background, Controls, addEdge, useNodesState, useEdgesState,
  Handle, Position, type Node, type Edge, type Connection, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  validateAutomationGraph, AUTOMATION_TRIGGER_LABELS, AUTOMATION_ACTION_LABELS,
  type AutomationGraph, type AutomationNode, type AutomationTriggerType, type AutomationActionType,
} from '@/lib/automation-graph'
import { updateAutomation } from '@/server/automations.actions'
import { NodeConfigDialog } from './node-config-dialog'
import type { AutomationRow } from '@/server/automations'

function TriggerNodeView({ data }: NodeProps) {
  const triggerType = (data as { triggerType?: AutomationTriggerType }).triggerType
  return (
    <div className="rounded-md border border-accent bg-accent/10 px-3 py-2 text-sm font-medium text-accent">
      Quando: {triggerType ? AUTOMATION_TRIGGER_LABELS[triggerType] : '…'}
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

function ConditionNodeView({ data }: NodeProps) {
  const d = data as { field?: string; operator?: string; value?: unknown }
  return (
    <div className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm">
      <Handle type="target" position={Position.Top} />
      Se: {d.field || '(configure)'} {d.operator ?? ''} {d.value != null ? String(d.value) : ''}
      <Handle type="source" position={Position.Bottom} id="true" style={{ left: '30%' }} className="!bg-emerald-500" />
      <Handle type="source" position={Position.Bottom} id="false" style={{ left: '70%' }} className="!bg-gray-400" />
      <div className="mt-1 flex justify-between text-[10px] text-gray-400"><span>Sim</span><span>Não</span></div>
    </div>
  )
}

function ActionNodeView({ data }: NodeProps) {
  const actionType = (data as { actionType?: AutomationActionType }).actionType
  return (
    <div className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm">
      <Handle type="target" position={Position.Top} />
      {actionType ? AUTOMATION_ACTION_LABELS[actionType] : '(configure)'}
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

const NODE_TYPES = { trigger: TriggerNodeView, condition: ConditionNodeView, action: ActionNodeView }

export function AutomationEditor({ automation }: { automation: AutomationRow }) {
  const initialGraph = automation.graph as unknown as AutomationGraph
  const [nodes, setNodes, onNodesChange] = useNodesState(initialGraph.nodes as unknown as Node[])
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialGraph.edges as unknown as Edge[])
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  const onConnect = useCallback((connection: Connection) => setEdges((eds) => addEdge(connection, eds)), [setEdges])

  function addNode(type: 'condition' | 'action') {
    const id = `${type}-${Date.now()}`
    const data = type === 'condition' ? { field: '', operator: 'equals', value: '' } : { actionType: 'create_task', params: {} }
    setNodes((nds) => [...nds, { id, type, position: { x: 250, y: 150 + nds.length * 90 }, data }])
  }

  function updateNodeData(nodeId: string, data: Record<string, unknown>) {
    setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data } : n)))
  }

  async function handleSave() {
    const graph: AutomationGraph = {
      nodes: nodes as unknown as AutomationGraph['nodes'],
      edges: edges.map((e) => ({
        id: e.id, source: e.source, target: e.target,
        sourceHandle: (e.sourceHandle as 'true' | 'false' | null) ?? undefined,
      })),
    }
    const validation = validateAutomationGraph(graph)
    if (!validation.valid) { setErrors(validation.errors); return }
    setErrors([])
    setSaving(true)
    const result = await updateAutomation(automation.id, { graph })
    setSaving(false)
    if (!result.ok) setErrors([result.message])
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) as unknown as AutomationNode | undefined

  return (
    <div className="flex h-[calc(100vh-3.5rem)]">
      <aside className="w-48 shrink-0 space-y-2 border-r border-gray-200 p-3">
        <button type="button" onClick={() => addNode('condition')} className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm hover:bg-gray-50">+ Condição</button>
        <button type="button" onClick={() => addNode('action')} className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm hover:bg-gray-50">+ Ação</button>
        <button
          type="button" onClick={handleSave} disabled={saving}
          className="w-full rounded-md bg-accent px-2 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {saving ? 'Salvando…' : 'Salvar'}
        </button>
        {errors.length > 0 && (
          <ul className="space-y-1 text-xs text-danger-600">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
      </aside>
      <div className="flex-1">
        <ReactFlowProvider>
          <ReactFlow
            nodes={nodes} edges={edges} nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            fitView
          >
            <Background /><Controls />
          </ReactFlow>
        </ReactFlowProvider>
      </div>
      {selectedNode && (
        <NodeConfigDialog
          node={selectedNode}
          onClose={() => setSelectedNodeId(null)}
          onSave={(data) => { updateNodeData(selectedNode.id, data); setSelectedNodeId(null) }}
        />
      )}
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/automation-editor.test.tsx`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add src/components/automations/automation-editor.tsx tests/unit/automation-editor.test.tsx
git commit -m "feat: canvas do editor de automação (React Flow)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 28: `automation-card.tsx` + `/automations/page.tsx` (lista, substitui o placeholder)

**Files:**
- Create: `src/components/automations/automation-card.tsx`
- Create: `tests/unit/automation-card.test.tsx`
- Modify: `src/app/(app)/automations/page.tsx` (era `PlaceholderPage`, vira Server Component real)
- Modify: `tests/unit/placeholder-pages.test.tsx` (remove a linha de Automações — a página deixa de ser síncrona/sem props, o mesmo que já aconteceu com Conversas na Fase 5)

**Interfaces:**
- Consumes: `listAutomationsForOrgWithClient`/`toggleAutomationActive` (Task 23), `AUTOMATION_TRIGGER_LABELS` (Task 25), `<PlaceholderPage>` (existente, estado vazio quando não há nenhuma automação).
- Produces: `<AutomationCard automation={AutomationRow}>`; rota `/automations` real.

- [ ] **Step 1: Escrever o teste do cartão (falhando)**

Criar `tests/unit/automation-card.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AutomationCard } from '@/components/automations/automation-card'
import * as automationsActions from '@/server/automations.actions'
import type { AutomationRow } from '@/server/automations'

vi.mock('@/server/automations.actions', () => ({ toggleAutomationActive: vi.fn() }))

const automation = {
  id: 'auto-1', organization_id: 'org-1', name: 'Lead novo', description: null,
  trigger_type: 'lead_created', trigger_config: {}, graph: {}, is_active: true,
  run_count: 3, last_run_at: '2026-09-01T10:00:00Z', last_error: null, created_by: 'user-1',
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
} as unknown as AutomationRow

describe('<AutomationCard>', () => {
  beforeEach(() => vi.mocked(automationsActions.toggleAutomationActive).mockReset())

  it('mostra nome, gatilho legível e contagem de execuções', () => {
    render(<AutomationCard automation={automation} />)
    expect(screen.getByText('Lead novo')).toBeInTheDocument()
    expect(screen.getByText(/quando: lead criado/i)).toBeInTheDocument()
    expect(screen.getByText(/3 execuções/i)).toBeInTheDocument()
  })

  it('alterna ativo/inativo ao clicar no badge', async () => {
    vi.mocked(automationsActions.toggleAutomationActive).mockResolvedValue({
      ok: true, data: { ...automation, is_active: false },
    })
    render(<AutomationCard automation={automation} />)
    fireEvent.click(screen.getByRole('button', { name: /ativa/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /inativa/i })).toBeInTheDocument())
    expect(automationsActions.toggleAutomationActive).toHaveBeenCalledWith('auto-1', false)
  })

  it('mostra o último erro quando existe', () => {
    render(<AutomationCard automation={{ ...automation, last_error: 'Tag não encontrada' } as AutomationRow} />)
    expect(screen.getByText(/tag não encontrada/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/automation-card.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `src/components/automations/automation-card.tsx`**

```tsx
'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toggleAutomationActive } from '@/server/automations.actions'
import { AUTOMATION_TRIGGER_LABELS, type AutomationTriggerType } from '@/lib/automation-graph'
import type { AutomationRow } from '@/server/automations'

export function AutomationCard({ automation }: { automation: AutomationRow }) {
  const [isActive, setIsActive] = useState(automation.is_active)
  const [pending, setPending] = useState(false)

  async function handleToggle() {
    setPending(true)
    const result = await toggleAutomationActive(automation.id, !isActive)
    setPending(false)
    if (result.ok) setIsActive(result.data.is_active)
  }

  return (
    <div className="rounded-md border border-gray-200 p-4">
      <div className="flex items-center justify-between">
        <Link href={`/automations/${automation.id}`} className="text-sm font-medium text-gray-900 hover:underline">
          {automation.name}
        </Link>
        <button
          type="button" onClick={handleToggle} disabled={pending}
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}
        >
          {isActive ? 'Ativa' : 'Inativa'}
        </button>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        Quando: {AUTOMATION_TRIGGER_LABELS[automation.trigger_type as AutomationTriggerType]}
      </p>
      <div className="mt-2 flex gap-4 text-xs text-gray-400">
        <span>{automation.run_count} execuções</span>
        {automation.last_run_at && <span>última: {new Date(automation.last_run_at).toLocaleString('pt-BR')}</span>}
      </div>
      {automation.last_error && <p className="mt-1 text-xs text-danger-600">Último erro: {automation.last_error}</p>}
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/automation-card.test.tsx`
Expected: PASS (3 testes).

- [ ] **Step 5: Substituir `src/app/(app)/automations/page.tsx`**

```tsx
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { listAutomationsForOrgWithClient } from '@/server/automations'
import { AutomationCard } from '@/components/automations/automation-card'
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default async function AutomationsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id
  const automations = await listAutomationsForOrgWithClient(supabase, organizationId)

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Automações</h1>
        <Link href="/automations/new" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
          Nova automação
        </Link>
      </div>
      {automations.length === 0 ? (
        <PlaceholderPage
          title="Nenhuma automação criada"
          description="Crie regras de gatilho, condição e ação para automatizar tarefas repetitivas da sua operação comercial."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {automations.map((a) => <AutomationCard key={a.id} automation={a} />)}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 6: Remover Automações de `tests/unit/placeholder-pages.test.tsx`**

A página deixou de ser um componente síncrono sem props — vira Server Component (`async`), assim
como `/conversations` já não está mais nessa suíte desde a Fase 5. Remover a linha
`{ Component: AutomationsPage, heading: /nenhuma automação criada/i },` e o import de
`AutomationsPage` do arquivo.

- [ ] **Step 7: Rodar a suíte de placeholder e confirmar que passa**

Run: `npx vitest run tests/unit/placeholder-pages.test.tsx`
Expected: PASS (2 testes restantes — Relatórios e Produtos).

- [ ] **Step 8: Commit**

```bash
git add src/components/automations/automation-card.tsx src/app/\(app\)/automations/page.tsx tests/unit/automation-card.test.tsx tests/unit/placeholder-pages.test.tsx
git commit -m "feat: lista de automações substitui o placeholder

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 29: `automation-history-tab.tsx` + `/automations/[id]/page.tsx` (editor + histórico em abas)

**Files:**
- Create: `src/components/automations/automation-history-tab.tsx`
- Create: `src/components/automations/automation-detail-client.tsx`
- Modify: `src/app/(app)/automations/[id]/page.tsx` (Create)
- Create: `tests/unit/automation-history-tab.test.tsx`

**Interfaces:**
- Consumes: `getAutomationWithClient`/`listAutomationRunsWithClient` (Task 23), `<AutomationEditor>` (Task 27).
- Produces: `<AutomationHistoryTab runs={AutomationRunRow[]}>` (tabela texto — sem gráfico, mesmo padrão do resto do CRM); `<AutomationDetailClient>` (abas Editor/Histórico, sem componente Tabs novo do shadcn — botões simples, mesmo padrão do seletor de filtro de `<ConversationList>` da Fase 5); rota `/automations/[id]`.

- [ ] **Step 1: Escrever o teste (falhando)**

Criar `tests/unit/automation-history-tab.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AutomationHistoryTab } from '@/components/automations/automation-history-tab'
import type { AutomationRunRow } from '@/server/automations'

describe('<AutomationHistoryTab>', () => {
  it('mostra mensagem quando não há execuções', () => {
    render(<AutomationHistoryTab runs={[]} />)
    expect(screen.getByText(/ainda não rodou/i)).toBeInTheDocument()
  })

  it('lista execuções com status e caminho percorrido', () => {
    const runs = [
      {
        id: 'r1', organization_id: 'org-1', automation_id: 'auto-1', job_id: 'job-1',
        record_type: 'lead', record_id: '12345678-aaaa-bbbb-cccc-000000000000',
        root_event_id: 'root-1', status: 'success',
        path: [{ node_id: 'a1', action_type: 'create_task', result: 'success' }],
        error: null, created_at: '2026-09-01T10:00:00Z',
      },
      {
        id: 'r2', organization_id: 'org-1', automation_id: 'auto-1', job_id: 'job-2',
        record_type: 'deal', record_id: '87654321-aaaa-bbbb-cccc-000000000000',
        root_event_id: 'root-2', status: 'error',
        path: [{ node_id: 'a1', action_type: 'add_tag', result: 'error', detail: 'Tag não encontrada' }],
        error: 'Tag não encontrada', created_at: '2026-09-01T11:00:00Z',
      },
    ] as unknown as AutomationRunRow[]
    render(<AutomationHistoryTab runs={runs} />)
    expect(screen.getByText('Sucesso')).toBeInTheDocument()
    expect(screen.getByText('Erro')).toBeInTheDocument()
    expect(screen.getByText(/tag não encontrada/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/automation-history-tab.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `src/components/automations/automation-history-tab.tsx`**

```tsx
import type { AutomationRunRow } from '@/server/automations'

const STATUS_LABELS: Record<string, string> = {
  success: 'Sucesso', error: 'Erro', blocked_depth: 'Bloqueado (profundidade)', skipped_duplicate: 'Duplicado (pulado)',
}

type RunPathStep = { node_id: string; action_type: string; result: string; detail?: string }

export function AutomationHistoryTab({ runs }: { runs: AutomationRunRow[] }) {
  if (runs.length === 0) {
    return <p className="p-6 text-sm text-gray-500">Esta automação ainda não rodou.</p>
  }

  return (
    <div className="overflow-x-auto p-6">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-xs text-gray-500">
            <th className="pb-2 pr-4">Quando</th>
            <th className="pb-2 pr-4">Registro</th>
            <th className="pb-2 pr-4">Status</th>
            <th className="pb-2">Ações</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => {
            const path = run.path as unknown as RunPathStep[]
            return (
              <tr key={run.id} className="border-b border-gray-100">
                <td className="py-2 pr-4 text-gray-500">{new Date(run.created_at).toLocaleString('pt-BR')}</td>
                <td className="py-2 pr-4 text-gray-700">{run.record_type} · {run.record_id.slice(0, 8)}</td>
                <td className="py-2 pr-4">
                  <span className={run.status === 'success' ? 'text-emerald-600' : run.status === 'error' ? 'text-danger-600' : 'text-gray-500'}>
                    {STATUS_LABELS[run.status] ?? run.status}
                  </span>
                </td>
                <td className="py-2 text-gray-500">
                  {path.map((step) => (
                    <span key={step.node_id} className="mr-2">
                      {step.action_type} ({step.result}{step.detail ? `: ${step.detail}` : ''})
                    </span>
                  ))}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/automation-history-tab.test.tsx`
Expected: PASS (2 testes).

- [ ] **Step 5: Implementar `automation-detail-client.tsx` e a rota `/automations/[id]`**

Criar `src/components/automations/automation-detail-client.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { AutomationEditor } from '@/components/automations/automation-editor'
import { AutomationHistoryTab } from '@/components/automations/automation-history-tab'
import type { AutomationRow, AutomationRunRow } from '@/server/automations'

export function AutomationDetailClient({
  automation, initialRuns,
}: { automation: AutomationRow; initialRuns: AutomationRunRow[] }) {
  const [tab, setTab] = useState<'editor' | 'history'>('editor')

  return (
    <div>
      <div className="flex gap-2 border-b border-gray-200 px-4">
        <button
          type="button" onClick={() => setTab('editor')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === 'editor' ? 'border-accent text-accent' : 'border-transparent text-gray-500'}`}
        >
          Editor
        </button>
        <button
          type="button" onClick={() => setTab('history')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === 'history' ? 'border-accent text-accent' : 'border-transparent text-gray-500'}`}
        >
          Histórico
        </button>
      </div>
      {tab === 'editor' ? <AutomationEditor automation={automation} /> : <AutomationHistoryTab runs={initialRuns} />}
    </div>
  )
}
```

Criar `src/app/(app)/automations/[id]/page.tsx`:

```tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAutomationWithClient, listAutomationRunsWithClient } from '@/server/automations'
import { AutomationDetailClient } from '@/components/automations/automation-detail-client'

export default async function AutomationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const automation = await getAutomationWithClient(supabase, id)
  if (!automation) notFound()
  const runs = await listAutomationRunsWithClient(supabase, id)

  return <AutomationDetailClient automation={automation} initialRuns={runs} />
}
```

- [ ] **Step 6: Commit**

```bash
git add src/components/automations/automation-history-tab.tsx src/components/automations/automation-detail-client.tsx src/app/\(app\)/automations/\[id\]/page.tsx tests/unit/automation-history-tab.test.tsx
git commit -m "feat: aba de histórico e rota de detalhe da automação

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 30: Sino de notificações real no `<Header>`

**Files:**
- Modify: `src/components/layout/header.tsx`
- Modify: `src/app/(app)/layout.tsx` (busca `initialNotifications` e repassa pro `<Header>`)
- Create: `tests/unit/header-notifications.test.tsx`

**Interfaces:**
- Consumes: `listNotificationsForUserWithClient` (Task 24, chamado no layout Server), `markNotificationRead`/`markAllNotificationsRead` (Task 24, chamados no client), `unreadCount` (Task 5).
- Produces: `<Header>` ganha a prop opcional `initialNotifications: NotificationRow[]` (default `[]` — os 4 testes de `tests/unit/header.test.tsx` que já chamam `<Header>` sem essa prop continuam passando sem alteração).

- [ ] **Step 1: Escrever o teste (falhando)**

Criar `tests/unit/header-notifications.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'
import * as notificationsActions from '@/server/notifications.actions'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/server/search.actions', () => ({ searchEntities: vi.fn().mockResolvedValue({ ok: true, data: [] }) }))
vi.mock('@/server/notifications.actions', () => ({
  markNotificationRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
  markAllNotificationsRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
}))

const notifications = [
  { id: 'n1', organization_id: 'org-1', recipient_id: 'u1', type: 'task_due', title: 'Tarefa vencendo', body: null, link_record_type: null, link_record_id: null, is_read: false, created_at: '2026-09-01T10:00:00Z' },
  { id: 'n2', organization_id: 'org-1', recipient_id: 'u1', type: 'automation_alert', title: 'Lead quente', body: null, link_record_type: 'lead', link_record_id: 'l1', is_read: true, created_at: '2026-09-01T09:00:00Z' },
] as never

describe('Header — notificações', () => {
  it('mostra o contador de não lidas e lista os títulos', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Org" organizationId="org-1" initialNotifications={notifications} />)
    expect(screen.getByText('1')).toBeInTheDocument() // badge de contagem
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText('Tarefa vencendo')).toBeInTheDocument()
    expect(screen.getByText('Lead quente')).toBeInTheDocument()
  })

  it('marcar uma como lida chama a action e some do contador', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Org" organizationId="org-1" initialNotifications={notifications} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    await userEvent.click(screen.getByText('Tarefa vencendo'))
    expect(notificationsActions.markNotificationRead).toHaveBeenCalledWith('n1')
    expect(screen.queryByText('1')).not.toBeInTheDocument()
  })

  it('marcar todas como lidas chama a action', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Org" organizationId="org-1" initialNotifications={notifications} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    await userEvent.click(screen.getByRole('button', { name: /marcar todas/i }))
    expect(notificationsActions.markAllNotificationsRead).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/header-notifications.test.tsx`
Expected: FAIL — `<Header>` ainda não aceita `initialNotifications`.

- [ ] **Step 3: Modificar `src/components/layout/header.tsx`**

No topo do arquivo, junto dos imports existentes, adicionar:

```ts
import { markNotificationRead, markAllNotificationsRead } from '@/server/notifications.actions'
import { unreadCount } from '@/lib/notifications'
import type { NotificationRow } from '@/server/notifications'
```

Trocar a assinatura da função `Header` para aceitar a nova prop:

```ts
export function Header({
  userEmail, organizationName, organizationId, initialNotifications = [],
}: {
  userEmail: string
  organizationName: string
  organizationId: string
  initialNotifications?: NotificationRow[]
}) {
```

Dentro do componente, junto dos outros `useState`, adicionar:

```ts
const [notifications, setNotifications] = useState(initialNotifications)
const unread = unreadCount(notifications)

async function handleMarkRead(id: string) {
  setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
  await markNotificationRead(id)
}

async function handleMarkAllRead() {
  setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
  await markAllNotificationsRead()
}
```

Substituir o bloco do `<Popover>` de notificações (o que hoje só mostra "Nenhuma notificação por
enquanto.") por:

```tsx
<Popover>
  <PopoverTrigger aria-label="Notificações" className="relative rounded-md p-2 hover:bg-gray-50">
    <Bell className="h-4 w-4 text-gray-600" />
    {unread > 0 && (
      <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-600 px-1 text-[10px] font-medium text-white">
        {unread}
      </span>
    )}
  </PopoverTrigger>
  <PopoverContent align="end" className="w-72">
    {notifications.length === 0 ? (
      <p className="text-sm text-gray-500">Nenhuma notificação por enquanto.</p>
    ) : (
      <>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-gray-500">Notificações</span>
          {unread > 0 && (
            <button type="button" onClick={handleMarkAllRead} className="text-xs text-accent hover:underline">
              Marcar todas como lidas
            </button>
          )}
        </div>
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {notifications.slice(0, 10).map((n) => (
            <li key={n.id}>
              <button
                type="button" onClick={() => handleMarkRead(n.id)}
                className={`block w-full rounded px-2 py-1.5 text-left text-sm hover:bg-gray-50 ${n.is_read ? 'text-gray-400' : 'font-medium text-gray-900'}`}
              >
                {n.title}
              </button>
            </li>
          ))}
        </ul>
        <Link href="/notifications" className="mt-2 block text-center text-xs text-accent hover:underline">
          Ver todas
        </Link>
      </>
    )}
  </PopoverContent>
</Popover>
```

- [ ] **Step 4: Modificar `src/app/(app)/layout.tsx`**

Adicionar a busca de notificações e a nova prop:

```ts
import { listNotificationsForUserWithClient } from '@/server/notifications'
```

Dentro de `AppLayout`, depois de resolver `memberships`:

```ts
const initialNotifications = await listNotificationsForUserWithClient(supabase, { limit: 10 })
```

E passar pro `<Header>`:

```tsx
<Header
  userEmail={user.email!}
  organizationName={memberships[0].organizations?.name ?? ''}
  organizationId={memberships[0].organization_id}
  initialNotifications={initialNotifications}
/>
```

- [ ] **Step 5: Rodar o teste novo e a suíte antiga do header**

Run: `npx vitest run tests/unit/header-notifications.test.tsx tests/unit/header.test.tsx`
Expected: PASS (3 + 4 = 7 testes) — os 4 testes antigos continuam passando porque
`initialNotifications` tem default `[]`.

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/header.tsx src/app/\(app\)/layout.tsx tests/unit/header-notifications.test.tsx
git commit -m "feat: sino do header lista notificações reais

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 31: `/notifications/page.tsx` + "Nova automação" na command palette

**Files:**
- Create: `src/components/notifications/notifications-list.tsx`
- Create: `src/app/(app)/notifications/page.tsx`
- Create: `tests/unit/notifications-list.test.tsx`
- Modify: `src/components/layout/command-palette.tsx`
- Modify: `tests/unit/command-palette.test.tsx`

**Interfaces:**
- Consumes: `listNotificationsForUserWithClient` (Task 24, no Server Component da página), `markNotificationRead`/`markAllNotificationsRead` (Task 24), `NOTIFICATION_LABELS` (Task 5).
- Produces: `<NotificationsList initialNotifications={NotificationRow[]}>` (filtro "só não lidas" local, sem paginação — mesmo volume esperado de `/conversations` na Fase 5, sem debito novo já que o `.limit(100)` da query cobre o caso de demonstração); rota `/notifications`.

**Nota de escopo:** "Automações" já está em `NAV_ITEMS` (`src/components/layout/nav-items.ts:20`) desde antes desta fase — a `CommandPalette` já lista "Ir para Automações" de graça, nada a mudar aí. Só falta "Nova automação" no grupo "Criar". Um item de navegação permanente pra "Notificações" na sidebar fica de fora — o sino já é o caminho principal, e "ver todas" leva pra `/notifications`.

- [ ] **Step 1: Escrever o teste de `<NotificationsList>` (falhando)**

Criar `tests/unit/notifications-list.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NotificationsList } from '@/components/notifications/notifications-list'
import * as notificationsActions from '@/server/notifications.actions'

vi.mock('@/server/notifications.actions', () => ({
  markNotificationRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
  markAllNotificationsRead: vi.fn().mockResolvedValue({ ok: true, data: null }),
}))

const notifications = [
  { id: 'n1', organization_id: 'org-1', recipient_id: 'u1', type: 'task_due', title: 'Tarefa vencendo', body: null, link_record_type: null, link_record_id: null, is_read: false, created_at: '2026-09-01T10:00:00Z' },
  { id: 'n2', organization_id: 'org-1', recipient_id: 'u1', type: 'automation_alert', title: 'Lead quente', body: null, link_record_type: 'lead', link_record_id: 'l1', is_read: true, created_at: '2026-09-01T09:00:00Z' },
] as never

describe('<NotificationsList>', () => {
  it('lista todas por padrão e filtra só não lidas ao marcar o checkbox', async () => {
    render(<NotificationsList initialNotifications={notifications} />)
    expect(screen.getByText('Tarefa vencendo')).toBeInTheDocument()
    expect(screen.getByText('Lead quente')).toBeInTheDocument()

    await userEvent.click(screen.getByLabelText(/só não lidas/i))
    expect(screen.getByText('Tarefa vencendo')).toBeInTheDocument()
    expect(screen.queryByText('Lead quente')).not.toBeInTheDocument()
  })

  it('marcar como lida chama a action e some o botão da linha', async () => {
    render(<NotificationsList initialNotifications={notifications} />)
    await userEvent.click(screen.getByRole('button', { name: /marcar como lida/i }))
    expect(notificationsActions.markNotificationRead).toHaveBeenCalledWith('n1')
    expect(screen.queryByRole('button', { name: /marcar como lida/i })).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npx vitest run tests/unit/notifications-list.test.tsx`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar `src/components/notifications/notifications-list.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { markNotificationRead, markAllNotificationsRead } from '@/server/notifications.actions'
import { NOTIFICATION_LABELS, type NotificationType } from '@/lib/notifications'
import type { NotificationRow } from '@/server/notifications'

export function NotificationsList({ initialNotifications }: { initialNotifications: NotificationRow[] }) {
  const [notifications, setNotifications] = useState(initialNotifications)
  const [onlyUnread, setOnlyUnread] = useState(false)
  const visible = onlyUnread ? notifications.filter((n) => !n.is_read) : notifications

  async function handleMarkRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
    await markNotificationRead(id)
  }

  async function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    await markAllNotificationsRead()
  }

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Notificações</h1>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm text-gray-600">
            <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} />
            Só não lidas
          </label>
          <button type="button" onClick={handleMarkAllRead} className="text-sm text-accent hover:underline">
            Marcar todas como lidas
          </button>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma notificação por aqui.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {visible.map((n) => (
            <li key={n.id} className="flex items-center justify-between py-3">
              <div>
                <p className={n.is_read ? 'text-sm text-gray-500' : 'text-sm font-medium text-gray-900'}>{n.title}</p>
                <p className="text-xs text-gray-400">
                  {NOTIFICATION_LABELS[n.type as NotificationType]} · {new Date(n.created_at).toLocaleString('pt-BR')}
                </p>
              </div>
              {!n.is_read && (
                <button type="button" onClick={() => handleMarkRead(n.id)} className="text-xs text-accent hover:underline">
                  Marcar como lida
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Criar a rota `/notifications`**

Criar `src/app/(app)/notifications/page.tsx`:

```tsx
import { createClient } from '@/lib/supabase/server'
import { listNotificationsForUserWithClient } from '@/server/notifications'
import { NotificationsList } from '@/components/notifications/notifications-list'

export default async function NotificationsPage() {
  const supabase = await createClient()
  const notifications = await listNotificationsForUserWithClient(supabase, { limit: 100 })
  return <NotificationsList initialNotifications={notifications} />
}
```

- [ ] **Step 5: Rodar o teste e confirmar que passa**

Run: `npx vitest run tests/unit/notifications-list.test.tsx`
Expected: PASS (2 testes).

- [ ] **Step 6: Acrescentar "Nova automação" à command palette**

Em `src/components/layout/command-palette.tsx`, acrescentar ao array `CREATE_ACTIONS`:

```ts
{ label: 'Criar automação', href: '/automations/new' },
```

- [ ] **Step 7: Acrescentar o teste em `tests/unit/command-palette.test.tsx`**

```ts
it('lista a ação de criar automação e navega direto pro fluxo de criação', async () => {
  render(<CommandPalette />)
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

  const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
  await userEvent.type(input, 'Criar automação')
  await userEvent.click(screen.getByText('Criar automação'))

  expect(push).toHaveBeenCalledWith('/automations/new')
})
```

- [ ] **Step 8: Rodar o teste da command palette**

Run: `npx vitest run tests/unit/command-palette.test.tsx`
Expected: PASS (6 testes).

- [ ] **Step 9: Commit**

```bash
git add src/components/notifications/notifications-list.tsx src/app/\(app\)/notifications/page.tsx src/components/layout/command-palette.tsx tests/unit/notifications-list.test.tsx tests/unit/command-palette.test.tsx
git commit -m "feat: página de notificações e atalho de criar automação na command palette

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 32: Seed — negócios demo, `stage_type` correto, automações e notificações de exemplo

**Files:**
- Modify: `src/server/seed.ts`
- Modify: `tests/integration/seed.test.ts`

**Interfaces:**
- Consumes: `pipeline`/`contacts`/`leads`/`juliana`/`thiago` (variáveis já existentes em `runSeed`), tabelas `deals`, `loss_reasons`, `tags`, `automations`, `automation_runs`, `notifications`.
- Produces: seed com negócios reais (inexistente até esta fase — débito pré-existente que esta task fecha, ver nota abaixo), 3 automações demo (uma com ramificação real), histórico simulado e notificações de exemplo.

**Nota — gap pré-existente que esta task fecha:** `runSeed` nunca criou nenhum negócio desde a Fase 2
— só pipeline/etapas vazias. Isso não impedia as fases anteriores (o kanban funciona vazio), mas a
Fase 6 depende de negócios reais pra `deal_idle`/`deal_won` fazerem sentido na demonstração. Também
descobri, ao inspecionar a criação de etapas, que nenhuma delas jamais recebeu `stage_type` — as 8
etapas nasciam todas `'open'` (o default da coluna), incluindo "Fechado ganho"/"Fechado perdido".
Sem corrigir isso agora, `deal_won`/`deal_lost` nunca disparariam para a organização de demonstração
(nem para nenhuma organização criada pelo fluxo de onboarding, mas esse é um problema de fases
anteriores — fora do escopo desta task, que só corrige o seed).

- [ ] **Step 1: Corrigir `stage_type` na criação das etapas**

Em `src/server/seed.ts`, substituir o bloco de criação de `pipeline_stages`:

```ts
const { error: stagesError } = await admin.from('pipeline_stages').insert(
  DEFAULT_STAGES.map((name, index) => ({ pipeline_id: pipeline.id, name, position: index }))
)
if (stagesError) throw stagesError
```

por:

```ts
// Índices 6 ("Fechado ganho") e 7 ("Fechado perdido") de DEFAULT_STAGES precisam do stage_type
// certo — sem isso nenhuma automação deal_won/deal_lost dispararia para a org de demonstração
// (gap pré-existente desde a Fase 2, nunca notado porque nada dependia disso até agora).
const STAGE_TYPE_BY_INDEX: Record<number, 'open' | 'won' | 'lost'> = { 6: 'won', 7: 'lost' }
const { data: stages, error: stagesError } = await admin.from('pipeline_stages').insert(
  DEFAULT_STAGES.map((name, index) => ({
    pipeline_id: pipeline.id, name, position: index, stage_type: STAGE_TYPE_BY_INDEX[index] ?? 'open',
  }))
).select()
if (stagesError) throw stagesError
```

- [ ] **Step 2: Criar negócios demo**

Logo depois do bloco de `leads` (antes de `const dayMs = 86_400_000`), adicionar:

```ts
const { data: lossReason, error: lossReasonError } = await admin.from('loss_reasons').insert({
  organization_id: organization.id, name: 'Preço muito alto',
}).select().single()
if (lossReasonError) throw lossReasonError

const stageByName = Object.fromEntries(stages!.map((s) => [s.name, s]))
const dealsPlan = [
  { title: 'Academia Zona Sul — plano anual', stageName: 'Novo Lead', contactId: contacts![0].id, ownerId: juliana, value: 4800, daysInStage: 12 },
  { title: 'Studio Fit — 20 matrículas', stageName: 'Qualificado', contactId: contacts![1].id, ownerId: juliana, value: 12000, daysInStage: 2 },
  { title: 'Personal Center — parceria', stageName: 'Fechado ganho', contactId: contacts![2].id, ownerId: thiago, value: 6500, daysInStage: 1 },
  { title: 'Box CrossFit Norte — proposta recusada', stageName: 'Fechado perdido', contactId: contacts![0].id, ownerId: thiago, value: 3000, daysInStage: 5 },
]

const deals: { id: string; title: string }[] = []
for (const d of dealsPlan) {
  const stage = stageByName[d.stageName]
  const enteredAt = new Date(Date.now() - d.daysInStage * 86_400_000).toISOString()
  const { data: deal, error: dealError } = await admin.from('deals').insert({
    organization_id: organization.id, title: d.title, pipeline_id: pipeline.id, stage_id: stage.id,
    contact_id: d.contactId, owner_id: d.ownerId, value: d.value, stage_entered_at: enteredAt,
    loss_reason_id: stage.stage_type === 'lost' ? lossReason.id : null,
    closed_at: stage.stage_type === 'won' || stage.stage_type === 'lost' ? enteredAt : null,
  }).select().single()
  if (dealError) throw dealError
  deals.push(deal!)
}
```

- [ ] **Step 3: Criar a tag "Reativar" (usada pela automação 2) e as automações demo**

Logo após o bloco de negócios:

```ts
const { data: reativarTag, error: tagError } = await admin.from('tags').insert({
  organization_id: organization.id, name: 'Reativar', color: '#dc2626',
}).select().single()
if (tagError) throw tagError

const carla = userIdsByEmail['carla.mendes@steelfit.demo']
const rafael = userIdsByEmail['rafael.souza@steelfit.demo']

const AUTOMATIONS_PLAN = [
  {
    name: 'Lead novo → tarefa de contato + alerta',
    triggerType: 'lead_created' as const,
    triggerConfig: {},
    graph: {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 250, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 100, y: 150 }, data: { actionType: 'create_task', params: { title: 'Ligar para o lead recém-chegado', type: 'call', dueInDays: 1 } } },
        { id: 'a2', type: 'action', position: { x: 400, y: 150 }, data: { actionType: 'create_alert', params: { recipientId: juliana, title: 'Novo lead! Responda rápido' } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }, { id: 'e2', source: 't', target: 'a2' }],
    },
  },
  {
    name: 'Negócio parado 7 dias → redistribui ou marca pra reativar',
    triggerType: 'deal_idle' as const,
    triggerConfig: { idle_days: 7 },
    graph: {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 250, y: 0 }, data: {} },
        { id: 'c1', type: 'condition', position: { x: 250, y: 150 }, data: { field: 'record.value', operator: 'gt', value: 5000 } },
        { id: 'a1', type: 'action', position: { x: 100, y: 300 }, data: { actionType: 'reassign', params: { mode: 'round_robin', memberIds: [carla, rafael] } } },
        { id: 'a2', type: 'action', position: { x: 400, y: 300 }, data: { actionType: 'add_tag', params: { tagId: reativarTag.id } } },
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    },
  },
  {
    name: 'Negócio ganho → onboarding',
    triggerType: 'deal_won' as const,
    triggerConfig: {},
    graph: {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 250, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 100, y: 150 }, data: { actionType: 'create_task', params: { title: 'Iniciar onboarding do cliente', type: 'meeting', dueInDays: 2 } } },
        { id: 'a2', type: 'action', position: { x: 400, y: 150 }, data: { actionType: 'log_activity', params: { activityType: 'note', result: 'Negócio fechado — cliente pronto pra onboarding' } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }, { id: 'e2', source: 't', target: 'a2' }],
    },
  },
]

const automations: { id: string; name: string }[] = []
for (const a of AUTOMATIONS_PLAN) {
  const { data: automation, error: automationError } = await admin.from('automations').insert({
    organization_id: organization.id, name: a.name, trigger_type: a.triggerType,
    trigger_config: a.triggerConfig, graph: a.graph, created_by: carla,
  }).select().single()
  if (automationError) throw automationError
  automations.push(automation!)
}
```

- [ ] **Step 4: Simular histórico de execução e notificações de exemplo**

Logo após o bloco de automações:

```ts
const wonDeal = deals.find((d) => d.title.startsWith('Personal Center'))!
const { error: runError } = await admin.from('automation_runs').insert({
  organization_id: organization.id, automation_id: automations[2].id, record_type: 'deal', record_id: wonDeal.id,
  root_event_id: crypto.randomUUID(), status: 'success',
  path: [
    { node_id: 'a1', action_type: 'create_task', result: 'success' },
    { node_id: 'a2', action_type: 'log_activity', result: 'success' },
  ],
})
if (runError) throw runError

const { error: notificationsError } = await admin.from('notifications').insert([
  { organization_id: organization.id, recipient_id: juliana, type: 'automation_alert', title: 'Novo lead! Responda rápido', is_read: false },
  { organization_id: organization.id, recipient_id: carla, type: 'task_due', title: 'Tarefa vencendo hoje: Iniciar onboarding do cliente', is_read: false },
  { organization_id: organization.id, recipient_id: carla, type: 'assigned_to_record', title: 'Você foi atribuído a um registro', is_read: true },
])
if (notificationsError) throw notificationsError
```

- [ ] **Step 5: Rodar o seed local e confirmar que passa**

Run: `npm run seed`
Expected: "Organização de demonstração criada" (ou "já existia", se já tiver rodado antes nesse
projeto Supabase — nesse caso, limpar a organização `steel-fit-academias` pelo dashboard antes de
testar esta task, já que o seed não recria negócios/automações para uma org que já existe).

- [ ] **Step 6: Acrescentar uma asserção a `tests/integration/seed.test.ts`**

No primeiro `it`, depois da asserção de `pipeline_stages`, acrescentar:

```ts
const { data: automations } = await admin.from('automations').select('id, trigger_type').eq('organization_id', result.organizationId)
expect(automations).toHaveLength(3)
expect(automations!.map((a) => a.trigger_type).sort()).toEqual(['deal_idle', 'deal_won', 'lead_created'])

const { data: deals } = await admin.from('deals').select('id').eq('organization_id', result.organizationId)
expect(deals!.length).toBeGreaterThanOrEqual(4)

const { data: stagesWithType } = await admin
  .from('pipeline_stages').select('name, stage_type').eq('pipeline_id', pipelines![0].id)
expect(stagesWithType!.find((s) => s.name === 'Fechado ganho')!.stage_type).toBe('won')
expect(stagesWithType!.find((s) => s.name === 'Fechado perdido')!.stage_type).toBe('lost')
```

- [ ] **Step 7: Rodar a suíte de seed**

Run: `npx vitest run tests/integration/seed.test.ts`
Expected: PASS (2 testes, com as novas asserções dentro do primeiro).

- [ ] **Step 8: Commit**

```bash
git add src/server/seed.ts tests/integration/seed.test.ts
git commit -m "feat: seed cria negócios, corrige stage_type ganho/perdido e automações demo

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

## Task 33: Verificação final

**Files:** nenhum arquivo novo — só verificação.

**Interfaces:** nenhuma.

**Lição da Fase 5 (repetir aqui):** nunca disparar `npm run build`/`npm run test` com
`run_in_background`/monitor — um subagente que fez isso travou 40+ minutos esperando uma
notificação que não voltava. Rodar tudo em primeiro plano, na mesma chamada, com timeout generoso
(até 600000ms). Se algum comando isolado ainda estourar o timeout, quebrar em dispatches menores
(um por comando), nunca reintroduzir background.

- [ ] **Step 1: Tipos**

Run: `npx tsc --noEmit`
Expected: sem erros. Se houver, são de tipagem do Supabase (`Database` desatualizado) ou de um
`as never`/`as unknown as X` faltando nas Tasks 1-32 — corrigir no arquivo correspondente, não
silenciar com `@ts-ignore`.

- [ ] **Step 2: Lint**

Run: `npm run lint`
Expected: sem erros. Avisos de import não utilizado nos componentes novos são o mais provável
(ex.: `AutomationActionType` importado mas não usado depois de um ajuste) — corrigir removendo o
import, não desabilitando a regra.

- [ ] **Step 3: Build de produção**

Run: `npm run build`
Expected: build limpo. Esta é a única forma de pegar o erro de `"use server"` dividindo arquivo com
outras exportações (não aparece no `tsc`) — se aparecer, é sinal de que alguma Task 8-16 acabou
misturando uma RPC helper com uma Server Action no mesmo arquivo (não deveria: RPCs são só SQL,
nunca ficam em arquivo `.ts`/`.actions.ts`).

- [ ] **Step 4: Suíte de testes unitários**

Run: `npx vitest run tests/unit`
Expected: todos os testes unitários das Tasks 4-6, 25-31 passando (grafo, notificações, rótulos,
componentes React).

- [ ] **Step 5: Suíte de testes de integração**

Run: `npx vitest run tests/integration`
Expected: todos os testes de integração das Tasks 1-3, 6-24, 32 passando contra o Supabase real na
nuvem. **Atenção:** essa rodada cria dezenas de organizações/usuários reais no projeto Supabase
configurado em `.env.local` (mesmo aviso do README desde a migração pra nuvem) — não é idempotente,
não rodar repetidamente sem necessidade.

- [ ] **Step 6: Suíte completa (dupla checagem)**

Run: `npm run test`
Expected: mesmo resultado dos Steps 4-5 combinados, confirmando que não há conflito entre os dois
conjuntos (ex.: um teste de integração vazando estado global que quebra um teste unitário rodando
depois na mesma suíte).

- [ ] **Step 7: Registrar o fechamento da fase**

Atualizar o `CLAUDE.md` (seção "Contexto do produto") marcando a Fase 6 como concluída e a Fase 7
(Relatórios) como próxima — mesmo padrão dos commits `docs: marca Fases 3-5 como concluídas` das
fases anteriores.

- [ ] **Step 8: Commit final**

```bash
git add CLAUDE.md
git commit -m "docs: marca Fase 6 (Automações) como concluída, Fase 7 como próxima

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```
