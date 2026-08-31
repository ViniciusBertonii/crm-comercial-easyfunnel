# Fase 3 — Tarefas/Agenda — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir Tarefas, Central de Tarefas, Agenda e Atividades — reaproveitando a timeline
(`activity_log`) e o contrato de Server Actions já estabelecidos, sem depender de nenhuma biblioteca
de calendário externa.

**Architecture:** `tasks` é a fonte de verdade; `calendar_events` é um espelho somente-leitura mantido
por trigger (`sync_task_calendar_event`) sempre que `due_date`+`due_time` ficam ambos preenchidos —
"criar evento no calendário" é sempre "criar uma tarefa com data/hora". `calendar_events.starts_at` é
`timestamp` **sem fuso horário** (não `timestamptz`): é a concatenação literal de `due_date`+`due_time`
tratada como texto local wall-clock, nunca convertida via UTC — essa é a mesma classe de bug que o
`isOverdue` do Kanban carrega desde a Fase 2 (ver Task 1), e a única forma de não repeti-la aqui é não
converter data/hora "soltas" para timestamp com fuso nenhuma vez no fluxo. Duas RPCs concentram os
efeitos colaterais transacionais: `complete_task` (marca concluída, remove o evento-espelho, opcionalmente
gera uma `activities` com resultado/observações, grava `task_completed` na timeline de cada entidade
vinculada) e `reschedule_task` (só move data/hora, o trigger cuida do resto). Toda criação/edição comum
de tarefa segue RLS direta (mesmo padrão de `deals`), sem RPC. Rotas `/tasks` e `/calendar` e os itens
de navegação correspondentes **já existem** (placeholders da Fase 0/2) — este plano substitui os
placeholders por implementações reais, sem tocar em `nav-items.ts`/sidebar.

**Tech Stack:** Next.js 15 App Router + TypeScript + Tailwind v4 + shadcn/ui (Radix) + Supabase
(Postgres/RLS/Auth, projeto na nuvem `crm-comercial-easyfunnel`, ref `gdcfkwbuturwrxqbrmee`) — mesma
stack das fases anteriores, sem adições.

**Spec:** `docs/superpowers/specs/2026-08-31-fase3-tarefas-agenda-design.md` (e o documento fonte
`docs/PROMPT_MESTRE.md`, seções 16, 17, 18, 19).

## Global Constraints

- Server Actions retornam `ActionResult<T>` (`{ ok: true, data } | { ok: false, message }`) — nunca
  `throw`. Ver `src/server/action-result.ts`.
- Qualquer arquivo com `'use server'` inline não pode misturar outras exportações se for importado por
  um Client Component — usar o padrão `nome.ts` (funções puras `algoWithClient(supabase, ...)`) +
  `nome.actions.ts` (`'use server'` como diretiva de arquivo, só exporta as actions).
- Toda tabela nova carrega `organization_id` e RLS habilitada, com policy de select/insert/update/delete
  explícita (mesmo que alguma negue tudo, como em `calendar_events`, que não tem policy de
  insert/update/delete nenhuma — só o trigger, que roda como `security definer`, escreve nela).
- Toda tabela com FK opcional para outra entidade organization-scoped precisa de um trigger
  `security definer` que valide, para cada FK não-nula, que o `organization_id` do registro referenciado
  bate com o do próprio registro — a RLS sozinha só cobre o lado do registro, nunca o lado da FK (lição
  da Fase 2, `validate_deal_ownership`).
- Todo teste de isolamento multi-tenant usa dois usuários reais em duas organizações reais (nunca
  mocks). Dois clientes Supabase reais no mesmo arquivo de teste precisam de
  `{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }` para não
  colidir via `localStorage` do jsdom.
- **O projeto usa Supabase na nuvem (não Docker local) desde 2026-08-31.** Não existe mais
  `npx supabase db reset`. Para aplicar cada migration nova, use a ferramenta `apply_migration` do MCP
  do Supabase (`mcp__supabase__apply_migration`, passando `project_id: gdcfkwbuturwrxqbrmee`) — é como
  todas as migrations até agora foram aplicadas. Depois de aplicar, gere os tipos com
  `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`
  (via **Bash/Git Bash**, nunca PowerShell). Os testes de integração rodam contra esse projeto na
  nuvem de verdade e não são idempotentes — cada arquivo de teste usa um sufixo único (`Date.now()`)
  em e-mails/slugs para nunca colidir com dados de execuções anteriores.
- **Adicionar valor a um enum existente exige uma migration própria, sem usar esse valor em nenhum
  outro comando na mesma migration** (o Postgres rejeita "unsafe use of new value of enum type"). Isso
  NÃO se aplica a criar um enum **novo** e usá-lo na mesma migration — só a `alter type ... add value`
  num enum que já existia antes dessa migration (mesmo padrão de `pipeline_stage_type` na Fase 2, criado
  e usado no mesmo arquivo).
- Ao escrever um trigger anexado a uma única tabela que ramifica por múltiplas colunas FK opcionais
  (ex.: `lead_id`/`contact_id`/`company_id`/`deal_id` em `tasks`), usar blocos `if ... end if;`
  independentes (não `elsif`) quando mais de um pode estar preenchido ao mesmo tempo — uma tarefa pode
  estar vinculada a um contato E a um negócio simultaneamente.
- Nunca derivar "hoje" ou comparar datas via `new Date().toISOString()`/`new Date(dateOnlyString)` —
  ambos ancoram em UTC e quebram perto da virada do dia em fusos negativos (Brasil, UTC-3). Usar sempre
  os helpers de `src/lib/dates.ts` (Task 1).
- Ao derivar `organization_id` numa página de detalhe, sempre usar o `organization_id` do próprio
  registro já carregado — nunca re-buscar a membership do usuário.
- Componentes shadcn/ui já instalados (Radix): `button`, `input`, `select`, `dialog`, `avatar`,
  `dropdown-menu`, `popover`, `command`, `textarea`, `input-group`. Nenhum componente novo é necessário
  — `<input type="date">`/`<input type="time">` nativos bastam para os campos de agendamento.
- Tokens de design em `src/app/globals.css` (`@theme inline`) — não introduzir cor/espaçamento ad-hoc.
- Rotas `/tasks` e `/calendar`, e os itens "Tarefas"/"Agenda" na sidebar/command palette, **já existem**
  (`src/components/layout/nav-items.ts`) apontando para páginas placeholder
  (`src/components/empty-states/placeholder-page.tsx`) — nenhuma task deste plano mexe em navegação.

---

## Task 1: Helper de data local (`src/lib/dates.ts`) + correção real do `isOverdue` do Kanban

**Files:**
- Create: `src/lib/dates.ts`
- Create: `tests/unit/dates.test.ts`
- Modify: `src/components/kanban/kanban-board.tsx`
- Modify: `tests/unit/kanban-board.test.tsx`

**Interfaces:**
- Produces: `getLocalDateISO(date?: Date): string`, `isBeforeLocalToday(dateISO: string, now?: Date): boolean` — usados por esta task (Kanban) e pela Task 11 (buckets da Central de Tarefas).

O Kanban da Fase 2 já teve um "fix" (commit `116b3f3`) para `isOverdue` marcar erroneamente como
atrasado um negócio com vencimento hoje — mas o fix trocou só a forma de comparar (`Date` → string),
mantendo `new Date().toISOString().slice(0, 10)` para "hoje", que ainda é a data em **UTC**. Depois de
~21h no horário de Brasília (UTC-3), o UTC já virou o dia seguinte, então o bug volta nas últimas horas
do dia local — e o teste existente não pega isso porque constrói seu cenário de "hoje" com o mesmo
método (UTC) que a implementação usa, sendo tautologicamente consistente com o bug.

- [ ] **Step 1: Escrever o teste do helper (falha primeiro)**

```ts
// tests/unit/dates.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { getLocalDateISO, isBeforeLocalToday } from '@/lib/dates'

describe('getLocalDateISO / isBeforeLocalToday — usam data local, não UTC', () => {
  const originalTz = process.env.TZ

  // Node lê process.env.TZ a cada chamada dos getters locais de Date (getFullYear/getMonth/getDate) —
  // não há cache que sobreviva à mudança dentro do mesmo processo. Forçamos America/Sao_Paulo (UTC-3)
  // para reproduzir de forma determinística o cenário que quebrava em produção, independente do fuso
  // horário real da máquina que roda o teste.
  beforeAll(() => { process.env.TZ = 'America/Sao_Paulo' })
  afterAll(() => { process.env.TZ = originalTz })

  it('às 22h locais (já é madrugada em UTC), retorna a data local, não a de UTC', () => {
    // 31/08/2026 22:00 em America/Sao_Paulo (UTC-3) = 01:00 UTC de 01/09/2026.
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(getLocalDateISO(localEvening)).toBe('2026-08-31')
  })

  it('data com vencimento hoje não é "antes de hoje" às 22h locais', () => {
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(isBeforeLocalToday('2026-08-31', localEvening)).toBe(false)
  })

  it('data com vencimento ontem é "antes de hoje"', () => {
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(isBeforeLocalToday('2026-08-30', localEvening)).toBe(true)
  })

  it('data com vencimento amanhã não é "antes de hoje"', () => {
    const localEvening = new Date('2026-08-31T22:00:00-03:00')
    expect(isBeforeLocalToday('2026-09-01', localEvening)).toBe(false)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/dates.test.ts`
Expected: FAIL (`src/lib/dates.ts` não existe)

- [ ] **Step 3: Implementar o helper**

```ts
// src/lib/dates.ts
export function getLocalDateISO(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isBeforeLocalToday(dateISO: string, now: Date = new Date()): boolean {
  return dateISO.slice(0, 10) < getLocalDateISO(now)
}
```

- [ ] **Step 4: Rodar o teste do helper**

Run: `npm run test -- tests/unit/dates.test.ts`
Expected: PASS

- [ ] **Step 5: Corrigir o teste tautológico do Kanban e adicionar o cenário real de fuso horário**

```tsx
// tests/unit/kanban-board.test.tsx — substituir o `it` "não mostra indicador de atraso..." por:
  it('não mostra indicador de atraso quando a previsão de fechamento é hoje', () => {
    const todayDeal: KanbanDeal = { ...deals[0], expected_close_date: getLocalDateISO() }
    render(<KanbanBoard stages={stages} deals={[todayDeal]} lossReasons={lossReasons} onMoveDeal={vi.fn()} />)
    expect(screen.queryByLabelText('Atrasado')).not.toBeInTheDocument()
  })
```

E adicionar o import no topo do arquivo: `import { getLocalDateISO } from '@/lib/dates'`.

Este teste sozinho não provaria a correção do bug de fuso (usa a mesma função que a implementação, tal
qual o teste original usava `toISOString`) — o teste de verdade contra o bug de fuso já está no
`dates.test.ts` (Step 1), que testa o helper isoladamente com TZ forçado. Aqui só garantimos que o
Kanban usa o helper corretamente.

- [ ] **Step 6: Corrigir `isOverdue` para usar o helper**

```tsx
// src/components/kanban/kanban-board.tsx
// Adicionar import no topo:
import { isBeforeLocalToday } from '@/lib/dates'

// Substituir a função isOverdue inteira por:
function isOverdue(deal: KanbanDeal, stage: KanbanStage): boolean {
  if (stage.stage_type !== 'open' || !deal.expected_close_date) return false
  return isBeforeLocalToday(deal.expected_close_date)
}
```

- [ ] **Step 7: Rodar todos os testes afetados**

Run: `npm run test -- tests/unit/dates.test.ts tests/unit/kanban-board.test.tsx`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/lib/dates.ts tests/unit/dates.test.ts src/components/kanban/kanban-board.tsx tests/unit/kanban-board.test.tsx
git commit -m "fix: isOverdue do kanban usa data local de verdade, nao UTC"
```

---

## Task 2: Extensão de `activity_event_type` para tarefas e atividades

**Files:**
- Create: `supabase/migrations/20260831130000_task_activity_event_types.sql`
- Test: `tests/integration/task-activity-event-types.test.ts`

**Interfaces:**
- Produces: `activity_event_type` passa a aceitar `'task_created'`, `'task_completed'`, `'activity_logged'`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/task-activity-event-types.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('extensão de activity_event_type para tarefas e atividades', () => {
  it('aceita task_created, task_completed e activity_logged em activity_log', async () => {
    const suffix = Date.now()
    await admin.auth.admin.createUser({ email: `evt-task-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true })
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    await client.auth.signInWithPassword({ email: `evt-task-${suffix}@teste.local`, password: 'senha-teste-123' })
    const { data: org, error: orgError } = await client.rpc('create_organization', {
      org_name: 'Evt Task Org', org_slug: `evt-task-org-${suffix}`,
    })
    if (orgError) throw orgError
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'Lead Evt' }).select().single()

    // activity_log só aceita escrita de triggers security definer — o client admin (service role)
    // contorna a RLS de propósito, só para confirmar que o Postgres aceita os novos valores do enum.
    // Os triggers de verdade que gravam esses eventos são testados nas Tasks 6 e 7.
    for (const eventType of ['task_created', 'task_completed', 'activity_logged']) {
      const { error } = await admin
        .from('activity_log')
        .insert({ organization_id: orgId, record_type: 'lead', record_id: lead!.id, event_type: eventType, payload: {} })
      expect(error).toBeNull()
    }
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/task-activity-event-types.test.ts`
Expected: FAIL (valores não existem no enum)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260831130000_task_activity_event_types.sql
--
-- Isolado numa migration própria, sem usar os novos valores em nenhum outro comando aqui: o
-- Postgres rejeita ("unsafe use of new value of enum type") usar um valor de enum na mesma
-- transação em que ele foi adicionado. As migrations seguintes (Tasks 6-7), que de fato usam esses
-- valores em triggers/RPC, são arquivos separados aplicados depois desta já estar comitada.
alter type activity_event_type add value 'task_created';
alter type activity_event_type add value 'task_completed';
alter type activity_event_type add value 'activity_logged';
```

- [ ] **Step 4: Aplicar a migration via MCP do Supabase**

Use a ferramenta `mcp__supabase__apply_migration` com `project_id: gdcfkwbuturwrxqbrmee`, `name:
task_activity_event_types`, e o conteúdo SQL acima.

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/task-activity-event-types.test.ts`
Expected: PASS

- [ ] **Step 6: Gerar tipos TypeScript atualizados**

Run (Bash/Git Bash): `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260831130000_task_activity_event_types.sql tests/integration/task-activity-event-types.test.ts src/types/database.types.ts
git commit -m "feat: estende activity_event_type para tarefas e atividades"
```

---

## Task 3: Tabela `tasks` + RLS + `validate_task_ownership` + teste de isolamento

**Files:**
- Create: `supabase/migrations/20260831130100_tasks.sql`
- Test: `tests/integration/tasks.test.ts`

**Interfaces:**
- Consumes: `leads`/`contacts`/`companies` (Fase 1), `deals` (Fase 2).
- Produces: enums `task_type`, `task_priority`, `task_status`; tabela `tasks (id, organization_id,
  title, type, owner_id, lead_id, contact_id, company_id, deal_id, due_date, due_time, priority,
  description, status, completed_at, created_at, updated_at)`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/tasks.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('isolamento e ownership de tasks entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let contactAId: string
  let dealAId: string
  let taskAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`task-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`task-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`task-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`task-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Task A Org', org_slug: `task-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientB.rpc('create_organization', {
      org_name: 'Task B Org', org_slug: `task-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Task A' }).select().single()
    contactAId = contact!.id

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    const { data: stage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio Task A', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contactAId })
      .select()
      .single()
    dealAId = deal!.id

    const { data: task, error: errTask } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Ligar para o contato', type: 'call', contact_id: contactAId, deal_id: dealAId })
      .select()
      .single()
    if (errTask) throw errTask
    taskAId = task.id
  })

  it('usuário A vê a tarefa que criou', async () => {
    const { data } = await clientA.from('tasks').select('*').eq('id', taskAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê a tarefa da organização A', async () => {
    const { data } = await clientB.from('tasks').select('*').eq('id', taskAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar a tarefa da organização A', async () => {
    const { data } = await clientB.from('tasks').update({ title: 'Hackeado' }).eq('id', taskAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue excluir a tarefa da organização A', async () => {
    await clientB.from('tasks').delete().eq('id', taskAId)
    const { data } = await clientA.from('tasks').select('*').eq('id', taskAId)
    expect(data).toHaveLength(1)
  })

  it('aceita uma tarefa solta, sem nenhum vínculo', async () => {
    const { error } = await clientA.from('tasks').insert({ organization_id: orgAId, title: 'Tarefa solta', type: 'general' })
    expect(error).toBeNull()
  })

  it('rejeita contact_id de outra organização', async () => {
    const { data: contactB } = await clientB.from('contacts').insert({ organization_id: orgBId, name: 'Contato B' }).select().single()
    const { error } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Tarefa cross-org', type: 'general', contact_id: contactB!.id })
    expect(error).not.toBeNull()
  })

  it('rejeita deal_id de outra organização', async () => {
    const { data: pipelineB } = await clientB.from('pipelines').insert({ organization_id: orgBId, name: 'Pipeline B' }).select().single()
    const { data: stageB } = await clientB
      .from('pipeline_stages').insert({ pipeline_id: pipelineB!.id, name: 'Etapa B', position: 0 }).select().single()
    const { data: contactB } = await clientB.from('contacts').insert({ organization_id: orgBId, name: 'Contato B2' }).select().single()
    const { data: dealB } = await clientB
      .from('deals')
      .insert({ organization_id: orgBId, title: 'Negócio B', pipeline_id: pipelineB!.id, stage_id: stageB!.id, contact_id: contactB!.id })
      .select()
      .single()

    const { error } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Tarefa cross-org deal', type: 'general', deal_id: dealB!.id })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/tasks.test.ts`
Expected: FAIL (tabela `tasks` não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260831130100_tasks.sql
create type task_type as enum ('call', 'whatsapp', 'email', 'meeting', 'follow_up', 'general', 'other');
create type task_priority as enum ('low', 'medium', 'high');
create type task_status as enum ('pending', 'completed');

create table tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  title text not null,
  type task_type not null default 'general',
  owner_id uuid references profiles(id),
  lead_id uuid references leads(id) on delete set null,
  contact_id uuid references contacts(id) on delete set null,
  company_id uuid references companies(id) on delete set null,
  deal_id uuid references deals(id) on delete set null,
  due_date date,
  due_time time,
  priority task_priority not null default 'medium',
  description text,
  status task_status not null default 'pending',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_organization_id_idx on tasks (organization_id);
create index tasks_owner_id_idx on tasks (owner_id);
create index tasks_lead_id_idx on tasks (lead_id);
create index tasks_contact_id_idx on tasks (contact_id);
create index tasks_company_id_idx on tasks (company_id);
create index tasks_deal_id_idx on tasks (deal_id);
create index tasks_due_date_idx on tasks (due_date);

alter table tasks enable row level security;

create policy "tasks_select_org" on tasks
  for select using (organization_id in (select public.user_organization_ids()));
create policy "tasks_insert_org" on tasks
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "tasks_update_org" on tasks
  for update using (organization_id in (select public.user_organization_ids()));
create policy "tasks_delete_org" on tasks
  for delete using (organization_id in (select public.user_organization_ids()));

-- Mesmo padrão de validate_deal_ownership (Fase 2, 20260830150210): a RLS só cobre o organization_id
-- do próprio registro, nunca o lado das FKs para outras entidades organization-scoped. Blocos `if`
-- independentes (não elsif): uma tarefa pode ter contact_id E deal_id preenchidos ao mesmo tempo.
create function public.validate_task_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_org_id uuid;
  contact_org_id uuid;
  company_org_id uuid;
  deal_org_id uuid;
begin
  if new.lead_id is not null then
    select organization_id into lead_org_id from leads where id = new.lead_id;
    if lead_org_id is distinct from new.organization_id then
      raise exception 'Lead não pertence a esta organização';
    end if;
  end if;

  if new.contact_id is not null then
    select organization_id into contact_org_id from contacts where id = new.contact_id;
    if contact_org_id is distinct from new.organization_id then
      raise exception 'Contato não pertence a esta organização';
    end if;
  end if;

  if new.company_id is not null then
    select organization_id into company_org_id from companies where id = new.company_id;
    if company_org_id is distinct from new.organization_id then
      raise exception 'Empresa não pertence a esta organização';
    end if;
  end if;

  if new.deal_id is not null then
    select organization_id into deal_org_id from deals where id = new.deal_id;
    if deal_org_id is distinct from new.organization_id then
      raise exception 'Negócio não pertence a esta organização';
    end if;
  end if;

  return new;
end;
$$;

create trigger tasks_validate_ownership
  before insert or update on tasks
  for each row execute function public.validate_task_ownership();
```

- [ ] **Step 4: Aplicar a migration via MCP do Supabase**

Use `mcp__supabase__apply_migration` com `project_id: gdcfkwbuturwrxqbrmee`, `name: tasks`, e o
conteúdo SQL acima.

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/tasks.test.ts`
Expected: PASS

- [ ] **Step 6: Gerar tipos TypeScript atualizados**

Run (Bash/Git Bash): `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260831130100_tasks.sql tests/integration/tasks.test.ts src/types/database.types.ts
git commit -m "feat: tabela tasks com RLS direta e validacao de ownership das FKs"
```

---

## Task 4: Tabela `activities` + RLS + `validate_activity_ownership` + teste de isolamento

**Files:**
- Create: `supabase/migrations/20260831130200_activities.sql`
- Test: `tests/integration/activities.test.ts`

**Interfaces:**
- Consumes: `leads`/`contacts`/`companies` (Fase 1), `deals` (Fase 2), `tasks` (Task 3).
- Produces: enum `activity_type`; tabela `activities (id, organization_id, type, occurred_at, owner_id,
  lead_id, contact_id, company_id, deal_id, result, observations, source_task_id, created_at)`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/activities.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('isolamento e ownership de activities entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let contactAId: string
  let activityAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`act-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`act-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`act-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`act-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Act A Org', org_slug: `act-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientB.rpc('create_organization', {
      org_name: 'Act B Org', org_slug: `act-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Act A' }).select().single()
    contactAId = contact!.id

    const { data: activity, error: errActivity } = await clientA
      .from('activities')
      .insert({ organization_id: orgAId, type: 'call', occurred_at: new Date().toISOString(), contact_id: contactAId, result: 'Atendeu' })
      .select()
      .single()
    if (errActivity) throw errActivity
    activityAId = activity.id
  })

  it('usuário A vê a atividade que criou', async () => {
    const { data } = await clientA.from('activities').select('*').eq('id', activityAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê a atividade da organização A', async () => {
    const { data } = await clientB.from('activities').select('*').eq('id', activityAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar nem excluir a atividade da organização A', async () => {
    const { data: updateData } = await clientB.from('activities').update({ result: 'Hackeado' }).eq('id', activityAId).select()
    expect(updateData).toEqual([])
    await clientB.from('activities').delete().eq('id', activityAId)
    const { data } = await clientA.from('activities').select('*').eq('id', activityAId)
    expect(data).toHaveLength(1)
  })

  it('aceita uma atividade solta, sem nenhum vínculo', async () => {
    const { error } = await clientA
      .from('activities')
      .insert({ organization_id: orgAId, type: 'note', occurred_at: new Date().toISOString() })
    expect(error).toBeNull()
  })

  it('rejeita contact_id de outra organização', async () => {
    const { data: contactB } = await clientB.from('contacts').insert({ organization_id: orgBId, name: 'Contato B' }).select().single()
    const { error } = await clientA
      .from('activities')
      .insert({ organization_id: orgAId, type: 'call', occurred_at: new Date().toISOString(), contact_id: contactB!.id })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/activities.test.ts`
Expected: FAIL (tabela `activities` não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260831130200_activities.sql
create type activity_type as enum ('call', 'meeting', 'message', 'email', 'note', 'follow_up', 'custom');

create table activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  type activity_type not null,
  occurred_at timestamptz not null default now(),
  owner_id uuid references profiles(id),
  lead_id uuid references leads(id) on delete set null,
  contact_id uuid references contacts(id) on delete set null,
  company_id uuid references companies(id) on delete set null,
  deal_id uuid references deals(id) on delete set null,
  result text,
  observations text,
  source_task_id uuid references tasks(id) on delete set null,
  created_at timestamptz not null default now()
);

create index activities_organization_id_idx on activities (organization_id);
create index activities_lead_id_idx on activities (lead_id);
create index activities_contact_id_idx on activities (contact_id);
create index activities_company_id_idx on activities (company_id);
create index activities_deal_id_idx on activities (deal_id);

alter table activities enable row level security;

create policy "activities_select_org" on activities
  for select using (organization_id in (select public.user_organization_ids()));
create policy "activities_insert_org" on activities
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "activities_update_org" on activities
  for update using (organization_id in (select public.user_organization_ids()));
create policy "activities_delete_org" on activities
  for delete using (organization_id in (select public.user_organization_ids()));

create function public.validate_activity_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_org_id uuid;
  contact_org_id uuid;
  company_org_id uuid;
  deal_org_id uuid;
begin
  if new.lead_id is not null then
    select organization_id into lead_org_id from leads where id = new.lead_id;
    if lead_org_id is distinct from new.organization_id then
      raise exception 'Lead não pertence a esta organização';
    end if;
  end if;

  if new.contact_id is not null then
    select organization_id into contact_org_id from contacts where id = new.contact_id;
    if contact_org_id is distinct from new.organization_id then
      raise exception 'Contato não pertence a esta organização';
    end if;
  end if;

  if new.company_id is not null then
    select organization_id into company_org_id from companies where id = new.company_id;
    if company_org_id is distinct from new.organization_id then
      raise exception 'Empresa não pertence a esta organização';
    end if;
  end if;

  if new.deal_id is not null then
    select organization_id into deal_org_id from deals where id = new.deal_id;
    if deal_org_id is distinct from new.organization_id then
      raise exception 'Negócio não pertence a esta organização';
    end if;
  end if;

  return new;
end;
$$;

create trigger activities_validate_ownership
  before insert or update on activities
  for each row execute function public.validate_activity_ownership();
```

- [ ] **Step 4: Aplicar a migration via MCP do Supabase**

Use `mcp__supabase__apply_migration` com `project_id: gdcfkwbuturwrxqbrmee`, `name: activities`, e o
conteúdo SQL acima.

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/activities.test.ts`
Expected: PASS

- [ ] **Step 6: Gerar tipos TypeScript atualizados**

Run (Bash/Git Bash): `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260831130200_activities.sql tests/integration/activities.test.ts src/types/database.types.ts
git commit -m "feat: tabela activities com RLS direta e validacao de ownership das FKs"
```

---

## Task 5: Tabela `calendar_events` (espelho somente-leitura) + trigger `sync_task_calendar_event`

**Files:**
- Create: `supabase/migrations/20260831130300_calendar_events.sql`
- Test: `tests/integration/calendar-events.test.ts`

**Interfaces:**
- Consumes: `tasks` (Task 3).
- Produces: tabela `calendar_events (id, organization_id, task_id, title, type, starts_at, owner_id,
  created_at)`, mantida só pelo trigger `sync_task_calendar_event` (sem policy de
  insert/update/delete — nenhum client escreve aqui diretamente).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/calendar-events.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('calendar_events: espelho de tasks com due_date + due_time', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`cal-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`cal-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Cal Org', org_slug: `cal-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
  })

  it('tarefa sem due_time não gera evento', async () => {
    const { data: task } = await client
      .from('tasks').insert({ organization_id: orgId, title: 'Sem horário', type: 'general', due_date: '2026-09-10' }).select().single()
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toEqual([])
  })

  it('tarefa com due_date + due_time gera um evento espelho', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Reunião com cliente', type: 'meeting', due_date: '2026-09-10', due_time: '14:00' })
      .select()
      .single()
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toHaveLength(1)
    expect(data![0].title).toBe('Reunião com cliente')
    expect(String(data![0].starts_at)).toContain('2026-09-10')
    expect(String(data![0].starts_at)).toContain('14:00')
  })

  it('atualizar o título/horário da tarefa atualiza o evento espelho', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Original', type: 'call', due_date: '2026-09-11', due_time: '09:00' })
      .select()
      .single()
    await client.from('tasks').update({ title: 'Renomeada', due_time: '10:30' }).eq('id', task!.id)
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toHaveLength(1)
    expect(data![0].title).toBe('Renomeada')
    expect(String(data![0].starts_at)).toContain('10:30')
  })

  it('remover o horário da tarefa remove o evento espelho', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Vai perder horário', type: 'call', due_date: '2026-09-12', due_time: '09:00' })
      .select()
      .single()
    await client.from('tasks').update({ due_time: null }).eq('id', task!.id)
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toEqual([])
  })

  it('excluir a tarefa remove o evento espelho (cascade)', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Vai ser excluída', type: 'call', due_date: '2026-09-13', due_time: '09:00' })
      .select()
      .single()
    await client.from('tasks').delete().eq('id', task!.id)
    const { data } = await client.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(data).toEqual([])
  })

  it('client não consegue escrever em calendar_events diretamente', async () => {
    const { data: task } = await client
      .from('tasks').insert({ organization_id: orgId, title: 'Base', type: 'call', due_date: '2026-09-14', due_time: '09:00' }).select().single()
    const { error } = await client
      .from('calendar_events')
      .insert({ organization_id: orgId, task_id: task!.id, title: 'Forjado', type: 'call', starts_at: '2026-01-01T00:00:00' })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/calendar-events.test.ts`
Expected: FAIL (tabela `calendar_events` não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260831130300_calendar_events.sql
--
-- starts_at é `timestamp` SEM fuso horário, de propósito: é a concatenação literal de
-- due_date + due_time, tratada como texto local wall-clock. Nunca convertemos isso para
-- timestamptz/UTC em nenhum ponto do fluxo — essa conversão é exatamente a classe de bug que o
-- isOverdue do Kanban carregou desde a Fase 2 (Task 1 deste plano). Não existe conceito de fuso
-- horário por organização/usuário neste produto ainda, então a única forma segura de não
-- reintroduzir esse bug é nunca fazer essa conversão.
create table calendar_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  task_id uuid not null unique references tasks(id) on delete cascade,
  title text not null,
  type task_type not null,
  starts_at timestamp not null,
  owner_id uuid references profiles(id),
  created_at timestamptz not null default now()
);

create index calendar_events_organization_id_idx on calendar_events (organization_id);
create index calendar_events_starts_at_idx on calendar_events (starts_at);

alter table calendar_events enable row level security;

-- Só select: nenhuma policy de insert/update/delete. O único caminho de escrita é o trigger abaixo,
-- que roda como security definer (dono da tabela) — igual ao padrão já usado por activity_log.
create policy "calendar_events_select_org" on calendar_events
  for select using (organization_id in (select public.user_organization_ids()));

create function public.sync_task_calendar_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.due_date is not null and new.due_time is not null then
    insert into calendar_events (organization_id, task_id, title, type, starts_at, owner_id)
    values (new.organization_id, new.id, new.title, new.type, (new.due_date + new.due_time), new.owner_id)
    on conflict (task_id) do update set
      title = excluded.title, type = excluded.type, starts_at = excluded.starts_at, owner_id = excluded.owner_id;
  else
    delete from calendar_events where task_id = new.id;
  end if;
  return new;
end;
$$;

create trigger tasks_sync_calendar_event
  after insert or update on tasks
  for each row execute function public.sync_task_calendar_event();
```

- [ ] **Step 4: Aplicar a migration via MCP do Supabase**

Use `mcp__supabase__apply_migration` com `project_id: gdcfkwbuturwrxqbrmee`, `name: calendar_events`,
e o conteúdo SQL acima.

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/calendar-events.test.ts`
Expected: PASS

- [ ] **Step 6: Gerar tipos TypeScript atualizados**

Run (Bash/Git Bash): `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260831130300_calendar_events.sql tests/integration/calendar-events.test.ts src/types/database.types.ts
git commit -m "feat: calendar_events como espelho somente-leitura de tasks agendadas"
```

---

## Task 6: Triggers de timeline — `task_created` e `activity_logged`

**Files:**
- Create: `supabase/migrations/20260831130400_task_activity_timeline_triggers.sql`
- Test: `tests/integration/task-activity-timeline.test.ts`

**Interfaces:**
- Consumes: `tasks` (Task 3), `activities` (Task 4), valores de enum da Task 2.
- Produces: `activity_log` recebe uma linha `task_created` para cada entidade vinculada quando uma
  tarefa é criada, e `activity_logged` para cada entidade vinculada quando uma atividade é criada.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/task-activity-timeline.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('timeline: task_created e activity_logged em múltiplas entidades vinculadas', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let contactId: string
  let dealId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tat-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`tat-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'TAT Org', org_slug: `tat-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato TAT' }).select().single()
    contactId = contact!.id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: deal } = await client
      .from('deals')
      .insert({ organization_id: orgId, title: 'Negócio TAT', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contactId })
      .select()
      .single()
    dealId = deal!.id
  })

  it('criar uma tarefa vinculada a contato e negócio grava task_created para os dois', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Ligar e negociar', type: 'call', contact_id: contactId, deal_id: dealId })
      .select()
      .single()

    const { data: contactLog } = await client
      .from('activity_log').select('*').eq('record_id', contactId).eq('event_type', 'task_created')
    expect(contactLog).toHaveLength(1)
    expect(contactLog![0].payload.task_id).toBe(task!.id)

    const { data: dealLog } = await client
      .from('activity_log').select('*').eq('record_id', dealId).eq('event_type', 'task_created')
    expect(dealLog).toHaveLength(1)
  })

  it('criar uma tarefa solta não grava nenhum task_created', async () => {
    const before = await client.from('activity_log').select('id').eq('event_type', 'task_created')
    await client.from('tasks').insert({ organization_id: orgId, title: 'Tarefa solta', type: 'general' })
    const after = await client.from('activity_log').select('id').eq('event_type', 'task_created')
    expect(after.data!.length).toBe(before.data!.length)
  })

  it('criar uma atividade vinculada a contato grava activity_logged', async () => {
    const { data: activity } = await client
      .from('activities')
      .insert({ organization_id: orgId, type: 'call', occurred_at: new Date().toISOString(), contact_id: contactId, result: 'Atendeu' })
      .select()
      .single()

    const { data: contactLog } = await client
      .from('activity_log').select('*').eq('record_id', contactId).eq('event_type', 'activity_logged')
    expect(contactLog).toHaveLength(1)
    expect(contactLog![0].payload.activity_id).toBe(activity!.id)
  })

  it('atualizar uma tarefa existente não grava um novo task_created (só no insert)', async () => {
    const { data: task } = await client
      .from('tasks').insert({ organization_id: orgId, title: 'Original', type: 'general', contact_id: contactId }).select().single()
    const before = await client.from('activity_log').select('id').eq('record_id', contactId).eq('event_type', 'task_created')
    await client.from('tasks').update({ title: 'Editada' }).eq('id', task!.id)
    const after = await client.from('activity_log').select('id').eq('record_id', contactId).eq('event_type', 'task_created')
    expect(after.data!.length).toBe(before.data!.length)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/task-activity-timeline.test.ts`
Expected: FAIL (não há trigger gravando `task_created`/`activity_logged`)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260831130400_task_activity_timeline_triggers.sql
create function public.log_task_created_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lead_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.lead_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  if new.contact_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.contact_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  if new.company_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.company_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  if new.deal_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.deal_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  return new;
end;
$$;

create trigger tasks_log_created
  after insert on tasks
  for each row execute function public.log_task_created_activity();

create function public.log_activity_logged()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lead_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.lead_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  if new.contact_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.contact_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  if new.company_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.company_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  if new.deal_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.deal_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  return new;
end;
$$;

create trigger activities_log_created
  after insert on activities
  for each row execute function public.log_activity_logged();
```

- [ ] **Step 4: Aplicar a migration via MCP do Supabase**

Use `mcp__supabase__apply_migration` com `project_id: gdcfkwbuturwrxqbrmee`, `name:
task_activity_timeline_triggers`, e o conteúdo SQL acima.

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/task-activity-timeline.test.ts`
Expected: PASS

- [ ] **Step 6: Gerar tipos TypeScript atualizados**

Run (Bash/Git Bash): `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260831130400_task_activity_timeline_triggers.sql tests/integration/task-activity-timeline.test.ts src/types/database.types.ts
git commit -m "feat: timeline registra criacao de tarefas e atividades nas entidades vinculadas"
```

---

## Task 7: RPC `complete_task`

**Files:**
- Create: `supabase/migrations/20260831130500_complete_task.sql`
- Test: `tests/integration/complete-task.test.ts`

**Interfaces:**
- Consumes: `tasks` (Task 3), `activities` (Task 4), `calendar_events` (Task 5).
- Produces: RPC `complete_task(p_task_id uuid, p_activity_result text default null, p_activity_observations text default null) returns tasks`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/complete-task.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('complete_task', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let contactAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`ct-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`ct-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`ct-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`ct-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'CT A Org', org_slug: `ct-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'CT B Org', org_slug: `ct-b-org-${suffix}` })

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato CT' }).select().single()
    contactAId = contact!.id
  })

  it('conclui sem registrar atividade quando resultado/observações não são informados', async () => {
    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Sem resultado', type: 'call', contact_id: contactAId, due_date: '2026-09-15', due_time: '09:00' })
      .select()
      .single()

    const { data, error } = await clientA.rpc('complete_task', { p_task_id: task!.id })
    expect(error).toBeNull()
    expect(data.status).toBe('completed')
    expect(data.completed_at).not.toBeNull()

    const { data: event } = await clientA.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(event).toEqual([])

    const { data: activities } = await clientA.from('activities').select('*').eq('source_task_id', task!.id)
    expect(activities).toEqual([])
  })

  it('conclui com resultado e observações gera uma activity vinculada', async () => {
    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Ligação de qualificação', type: 'call', contact_id: contactAId })
      .select()
      .single()

    const { data, error } = await clientA.rpc('complete_task', {
      p_task_id: task!.id, p_activity_result: 'Atendeu e agendou reunião', p_activity_observations: 'Ligar de novo semana que vem',
    })
    expect(error).toBeNull()
    expect(data.status).toBe('completed')

    const { data: activities } = await clientA.from('activities').select('*').eq('source_task_id', task!.id)
    expect(activities).toHaveLength(1)
    expect(activities![0].type).toBe('call')
    expect(activities![0].result).toBe('Atendeu e agendou reunião')
    expect(activities![0].contact_id).toBe(contactAId)

    const { data: log } = await clientA.from('activity_log').select('*').eq('record_id', contactAId).eq('event_type', 'task_completed')
    expect(log).toHaveLength(1)
  })

  it('usuário B não consegue concluir uma tarefa da organização A', async () => {
    const { data: task } = await clientA
      .from('tasks').insert({ organization_id: orgAId, title: 'Tarefa A', type: 'general' }).select().single()
    const { error } = await clientB.rpc('complete_task', { p_task_id: task!.id })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/complete-task.test.ts`
Expected: FAIL (RPC não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260831130500_complete_task.sql
create function public.complete_task(
  p_task_id uuid,
  p_activity_result text default null,
  p_activity_observations text default null
)
returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  src tasks;
  is_member boolean;
  updated_task tasks;
  mapped_type activity_type;
begin
  select * into src from tasks where id = p_task_id for update;

  if not found then
    raise exception 'Tarefa não encontrada';
  end if;

  select exists(
    select 1 from memberships where organization_id = src.organization_id and user_id = auth.uid()
  ) into is_member;

  if not is_member then
    raise exception 'Você não tem acesso a esta tarefa';
  end if;

  update tasks set status = 'completed', completed_at = now(), updated_at = now()
  where id = p_task_id
  returning * into updated_task;

  -- Remoção explícita, não deixada para o trigger de espelho (Task 5): concluir não
  -- necessariamente muda due_date/due_time, então o trigger AFTER UPDATE poderia não disparar a
  -- remoção sozinho. Rodar depois do update acima garante que este delete vence qualquer upsert
  -- que o trigger tenha feito na mesma instrução de update.
  delete from calendar_events where task_id = p_task_id;

  if p_activity_result is not null or p_activity_observations is not null then
    mapped_type := case src.type
      when 'call' then 'call'::activity_type
      when 'whatsapp' then 'message'::activity_type
      when 'email' then 'email'::activity_type
      when 'meeting' then 'meeting'::activity_type
      when 'follow_up' then 'follow_up'::activity_type
      else 'custom'::activity_type
    end;

    insert into activities (
      organization_id, type, occurred_at, owner_id, lead_id, contact_id, company_id, deal_id,
      result, observations, source_task_id
    ) values (
      src.organization_id, mapped_type, now(), src.owner_id, src.lead_id, src.contact_id, src.company_id, src.deal_id,
      p_activity_result, p_activity_observations, src.id
    );
  end if;

  if src.lead_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'lead', src.lead_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.contact_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'contact', src.contact_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.company_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'company', src.company_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.deal_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'deal', src.deal_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  return updated_task;
end;
$$;

revoke all on function public.complete_task(uuid, text, text) from public;
revoke execute on function public.complete_task(uuid, text, text) from anon;
grant execute on function public.complete_task(uuid, text, text) to authenticated;
```

- [ ] **Step 4: Aplicar a migration via MCP do Supabase**

Use `mcp__supabase__apply_migration` com `project_id: gdcfkwbuturwrxqbrmee`, `name: complete_task`, e
o conteúdo SQL acima.

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/complete-task.test.ts`
Expected: PASS

- [ ] **Step 6: Gerar tipos TypeScript atualizados**

Run (Bash/Git Bash): `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260831130500_complete_task.sql tests/integration/complete-task.test.ts src/types/database.types.ts
git commit -m "feat: RPC complete_task com geracao opcional de atividade e remocao do evento espelho"
```

---

## Task 8: RPC `reschedule_task`

**Files:**
- Create: `supabase/migrations/20260831130600_reschedule_task.sql`
- Test: `tests/integration/reschedule-task.test.ts`

**Interfaces:**
- Consumes: `tasks` (Task 3), `calendar_events`/trigger de espelho (Task 5).
- Produces: RPC `reschedule_task(p_task_id uuid, p_due_date date, p_due_time time default null) returns tasks`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/reschedule-task.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('reschedule_task', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rt-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rt-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`rt-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`rt-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'RT A Org', org_slug: `rt-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'RT B Org', org_slug: `rt-b-org-${suffix}` })
  })

  it('reagenda data e horário, e o evento espelho acompanha', async () => {
    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Ligação', type: 'call', due_date: '2026-09-20', due_time: '09:00' })
      .select()
      .single()

    const { data, error } = await clientA.rpc('reschedule_task', {
      p_task_id: task!.id, p_due_date: '2026-09-22', p_due_time: '15:30',
    })
    expect(error).toBeNull()
    expect(data.due_date).toBe('2026-09-22')
    expect(data.due_time).toBe('15:30:00')

    const { data: event } = await clientA.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(String(event![0].starts_at)).toContain('2026-09-22')
    expect(String(event![0].starts_at)).toContain('15:30')
  })

  it('reagendar sem horário remove o evento espelho', async () => {
    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Vai virar sem horário', type: 'call', due_date: '2026-09-20', due_time: '09:00' })
      .select()
      .single()

    await clientA.rpc('reschedule_task', { p_task_id: task!.id, p_due_date: '2026-09-25' })
    const { data: event } = await clientA.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(event).toEqual([])
  })

  it('usuário B não consegue reagendar uma tarefa da organização A', async () => {
    const { data: task } = await clientA
      .from('tasks').insert({ organization_id: orgAId, title: 'Tarefa A', type: 'general' }).select().single()
    const { error } = await clientB.rpc('reschedule_task', { p_task_id: task!.id, p_due_date: '2026-09-30' })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/reschedule-task.test.ts`
Expected: FAIL (RPC não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260831130600_reschedule_task.sql
create function public.reschedule_task(p_task_id uuid, p_due_date date, p_due_time time default null)
returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  src tasks;
  is_member boolean;
  updated_task tasks;
begin
  select * into src from tasks where id = p_task_id for update;

  if not found then
    raise exception 'Tarefa não encontrada';
  end if;

  select exists(
    select 1 from memberships where organization_id = src.organization_id and user_id = auth.uid()
  ) into is_member;

  if not is_member then
    raise exception 'Você não tem acesso a esta tarefa';
  end if;

  update tasks set due_date = p_due_date, due_time = p_due_time, updated_at = now()
  where id = p_task_id
  returning * into updated_task;

  return updated_task;
end;
$$;

revoke all on function public.reschedule_task(uuid, date, time) from public;
revoke execute on function public.reschedule_task(uuid, date, time) from anon;
grant execute on function public.reschedule_task(uuid, date, time) to authenticated;
```

- [ ] **Step 4: Aplicar a migration via MCP do Supabase**

Use `mcp__supabase__apply_migration` com `project_id: gdcfkwbuturwrxqbrmee`, `name: reschedule_task`,
e o conteúdo SQL acima.

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/reschedule-task.test.ts`
Expected: PASS

- [ ] **Step 6: Gerar tipos TypeScript atualizados**

Run (Bash/Git Bash): `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20260831130600_reschedule_task.sql tests/integration/reschedule-task.test.ts src/types/database.types.ts
git commit -m "feat: RPC reschedule_task"
```

---

## Task 9: `tasks.ts` / `tasks.actions.ts` — CRUD + `completeTask`/`rescheduleTask`

**Files:**
- Create: `src/server/tasks.ts`
- Create: `src/server/tasks.actions.ts`
- Test: `tests/integration/tasks-actions.test.ts`

**Interfaces:**
- Consumes: `tasks` (Task 3), RPCs `complete_task`/`reschedule_task` (Tasks 7-8).
- Produces: `createTaskWithClient`, `updateTaskWithClient`, `deleteTaskWithClient` (funções puras);
  Server Actions `createTask`, `updateTask`, `deleteTask`, `completeTask`, `rescheduleTask`.

- [ ] **Step 1: Escrever o teste das funções puras (falha primeiro)**

```ts
// tests/integration/tasks-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createTaskWithClient, updateTaskWithClient, deleteTaskWithClient } from '@/server/tasks'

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

describe('tasks: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`taskact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`taskact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'TaskAct Org', org_slug: `taskact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
  })

  it('cria, atualiza e exclui uma tarefa', async () => {
    const task = await createTaskWithClient(client as never, orgId, { title: 'Ligar', type: 'call' })
    expect(task.title).toBe('Ligar')
    expect(task.status).toBe('pending')

    const updated = await updateTaskWithClient(client as never, task.id, { title: 'Ligar de novo', priority: 'high' })
    expect(updated.title).toBe('Ligar de novo')
    expect(updated.priority).toBe('high')

    await deleteTaskWithClient(client as never, task.id)
    const { data } = await client.from('tasks').select('*').eq('id', task.id)
    expect(data).toEqual([])
  })

  it('updateTaskWithClient ignora due_date/due_time mesmo se o tipo TS for contornado', async () => {
    const task = await createTaskWithClient(client as never, orgId, {
      title: 'Protegida', type: 'call', due_date: '2026-10-01', due_time: '09:00',
    })

    // O tipo TaskUpdateInput não permite due_date/due_time — este `as never` simula um chamador
    // que contorna o TypeScript, provando que a proteção é em runtime, não só em tipo. Reagendar
    // só pode acontecer via reschedule_task (Task 8), nunca por um update comum.
    await updateTaskWithClient(client as never, task.id, {
      title: 'Protegida Editada', due_date: '2026-12-25', due_time: '23:59',
    } as never)

    const { data: reloaded } = await client.from('tasks').select('*').eq('id', task.id).single()
    expect(reloaded!.title).toBe('Protegida Editada')
    expect(reloaded!.due_date).toBe('2026-10-01')
    expect(reloaded!.due_time).toBe('09:00:00')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/tasks-actions.test.ts`
Expected: FAIL (`src/server/tasks.ts` não existe)

- [ ] **Step 3: Criar `src/server/tasks.ts`**

```ts
// src/server/tasks.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type TaskInput = {
  title: string
  type: Database['public']['Enums']['task_type']
  owner_id?: string | null
  lead_id?: string | null
  contact_id?: string | null
  company_id?: string | null
  deal_id?: string | null
  due_date?: string | null
  due_time?: string | null
  priority?: Database['public']['Enums']['task_priority']
  description?: string
}

// due_date/due_time ficam de fora de update comum: reagendar só pode acontecer via RPC
// reschedule_task (Task 8), nunca por edição direta do registro — mesmo raciocínio de
// DealUpdateInput excluir stage_id/pipeline_id na Fase 2.
export type TaskUpdateInput = Omit<TaskInput, 'due_date' | 'due_time'>

export async function createTaskWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: TaskInput
) {
  const { data, error } = await supabase
    .from('tasks')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a tarefa.')
  return data
}

export async function updateTaskWithClient(
  supabase: SupabaseClient<Database>,
  taskId: string,
  input: Partial<TaskUpdateInput>
) {
  // Defesa em profundidade: o tipo já exclui due_date/due_time, mas removemos em runtime também,
  // para o caso de um chamador em JS puro (sem checagem de tipo) enviá-los mesmo assim.
  const { due_date: _dueDate, due_time: _dueTime, ...safeInput } = input as Partial<TaskInput>

  const { data, error } = await supabase
    .from('tasks')
    .update(safeInput)
    .eq('id', taskId)
    .select()
    .single()

  if (error) throw new Error('Não foi possível atualizar a tarefa.')
  return data
}

export async function deleteTaskWithClient(supabase: SupabaseClient<Database>, taskId: string) {
  const { data, error } = await supabase.from('tasks').delete().eq('id', taskId).select()
  if (error) throw new Error('Não foi possível excluir a tarefa.')
  if (!data || data.length === 0) throw new Error('Tarefa não encontrada.')
}
```

- [ ] **Step 4: Criar `src/server/tasks.actions.ts`**

```ts
// src/server/tasks.actions.ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createTaskWithClient, updateTaskWithClient, deleteTaskWithClient } from './tasks'
import type { TaskInput, TaskUpdateInput } from './tasks'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Task = Database['public']['Tables']['tasks']['Row']

export async function createTask(organizationId: string, input: TaskInput): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    const data = await createTaskWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateTask(taskId: string, input: Partial<TaskUpdateInput>): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    const data = await updateTaskWithClient(supabase, taskId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteTask(taskId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteTaskWithClient(supabase, taskId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function completeTask(
  taskId: string, activityResult?: string, activityObservations?: string
): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    // `<TaskCompleteDialog>` sempre chama isto com strings (possivelmente vazias, nunca
    // undefined) — normalizar string vazia para undefined aqui é o que faz o parâmetro RPC virar
    // SQL NULL de verdade (supabase-js/PostgREST omite do payload uma chave com valor undefined),
    // que é a condição que `complete_task` usa pra decidir se gera uma Activity (Task 7).
    const { data, error } = await supabase.rpc('complete_task', {
      p_task_id: taskId, p_activity_result: activityResult || undefined, p_activity_observations: activityObservations || undefined,
    })
    if (error) throw new Error(error.message)
    return { ok: true, data: data as Task }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function rescheduleTask(taskId: string, dueDate: string, dueTime?: string): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('reschedule_task', {
      p_task_id: taskId, p_due_date: dueDate, p_due_time: dueTime,
    })
    if (error) throw new Error(error.message)
    return { ok: true, data: data as Task }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/tasks-actions.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/server/tasks.ts src/server/tasks.actions.ts tests/integration/tasks-actions.test.ts
git commit -m "feat: CRUD de tasks via funcoes puras + server actions"
```

---

## Task 10: `activities.ts` / `activities.actions.ts` — criação de atividade solta

**Files:**
- Create: `src/server/activities.ts`
- Create: `src/server/activities.actions.ts`
- Test: `tests/integration/activities-actions.test.ts`

**Interfaces:**
- Consumes: `activities` (Task 4).
- Produces: `createActivityWithClient` (função pura); Server Action `createActivity`.

Sem `update`/`delete`: a seção 19 do PROMPT_MESTRE não pede editar nem excluir uma atividade já
registrada, e adicionar isso agora seria além do que a fase pede (YAGNI).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/activities-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createActivityWithClient } from '@/server/activities'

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

describe('activities: criação via função pura', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let contactId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`actact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`actact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'ActAct Org', org_slug: `actact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato ActAct' }).select().single()
    contactId = contact!.id
  })

  it('cria uma atividade solta vinculada a um contato', async () => {
    const activity = await createActivityWithClient(client as never, orgId, {
      type: 'meeting', contact_id: contactId, result: 'Reunião produtiva', observations: 'Enviar proposta',
    })
    expect(activity.type).toBe('meeting')
    expect(activity.contact_id).toBe(contactId)
    expect(activity.occurred_at).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/activities-actions.test.ts`
Expected: FAIL (`src/server/activities.ts` não existe)

- [ ] **Step 3: Criar `src/server/activities.ts`**

```ts
// src/server/activities.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type ActivityInput = {
  type: Database['public']['Enums']['activity_type']
  occurred_at?: string
  owner_id?: string | null
  lead_id?: string | null
  contact_id?: string | null
  company_id?: string | null
  deal_id?: string | null
  result?: string
  observations?: string
}

export async function createActivityWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: ActivityInput
) {
  const { data, error } = await supabase
    .from('activities')
    .insert({ organization_id: organizationId, occurred_at: input.occurred_at ?? new Date().toISOString(), ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível registrar a atividade.')
  return data
}
```

- [ ] **Step 4: Criar `src/server/activities.actions.ts`**

```ts
// src/server/activities.actions.ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createActivityWithClient } from './activities'
import type { ActivityInput } from './activities'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Activity = Database['public']['Tables']['activities']['Row']

export async function createActivity(organizationId: string, input: ActivityInput): Promise<ActionResult<Activity>> {
  try {
    const supabase = await createClient()
    const data = await createActivityWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/activities-actions.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/server/activities.ts src/server/activities.actions.ts tests/integration/activities-actions.test.ts
git commit -m "feat: criacao de atividades soltas via funcao pura + server action"
```

---

## Task 11: `src/lib/task-buckets.ts` — agrupamento puro para a Central de Tarefas

**Files:**
- Create: `src/lib/task-buckets.ts`
- Create: `tests/unit/task-buckets.test.ts`

**Interfaces:**
- Consumes: `getLocalDateISO` (Task 1).
- Produces: `bucketizeTasks(tasks, now?): Record<TaskBucket, TaskForBucketing[]>`, tipo `TaskBucket =
  'overdue' | 'today' | 'tomorrow' | 'this_week' | 'later' | 'completed'`.

Lógica pura, sem I/O, para poder testar as regras de agrupamento (a parte mais fácil de errar da
Central de Tarefas) sem precisar de banco — o mesmo motivo pelo qual `filter-state.ts` e
`entity-tables.ts` são funções puras testadas isoladamente.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/unit/task-buckets.test.ts
import { describe, it, expect } from 'vitest'
import { bucketizeTasks, type TaskForBucketing } from '@/lib/task-buckets'

function makeTask(overrides: Partial<TaskForBucketing>): TaskForBucketing {
  return { id: 't1', due_date: null, status: 'pending', ...overrides }
}

describe('bucketizeTasks', () => {
  const now = new Date('2026-08-31T10:00:00-03:00') // segunda-feira

  it('tarefa concluída vai para "completed" independente da data', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2020-01-01', status: 'completed' })], now)
    expect(result.completed.map((t) => t.id)).toEqual(['a'])
    expect(result.overdue).toEqual([])
  })

  it('tarefa pendente sem due_date vai para "later"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: null })], now)
    expect(result.later.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente com due_date no passado vai para "overdue"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-08-30' })], now)
    expect(result.overdue.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente com due_date hoje vai para "today"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-08-31' })], now)
    expect(result.today.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente com due_date amanhã vai para "tomorrow"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-09-01' })], now)
    expect(result.tomorrow.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente dentro dos próximos 7 dias (mas não hoje/amanhã) vai para "this_week"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-09-05' })], now)
    expect(result.this_week.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente além dos próximos 7 dias vai para "later"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-09-10' })], now)
    expect(result.later.map((t) => t.id)).toEqual(['a'])
  })

  it('não confunde UTC com local perto da meia-noite (mesma classe de bug do isOverdue)', () => {
    // 22h de segunda em São Paulo — em UTC já é terça de madrugada.
    const lateEvening = new Date('2026-08-31T22:00:00-03:00')
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-08-31' })], lateEvening)
    expect(result.today.map((t) => t.id)).toEqual(['a'])
    expect(result.overdue).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/task-buckets.test.ts`
Expected: FAIL (`src/lib/task-buckets.ts` não existe)

- [ ] **Step 3: Implementar**

```ts
// src/lib/task-buckets.ts
import { getLocalDateISO } from './dates'

export type TaskBucket = 'overdue' | 'today' | 'tomorrow' | 'this_week' | 'later' | 'completed'

export type TaskForBucketing = {
  id: string
  due_date: string | null
  status: 'pending' | 'completed'
}

function addDays(dateISO: string, days: number): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  const date = new Date(year, month - 1, day + days)
  return getLocalDateISO(date)
}

export function bucketizeTasks<T extends TaskForBucketing>(tasks: T[], now: Date = new Date()): Record<TaskBucket, T[]> {
  const result: Record<TaskBucket, T[]> = { overdue: [], today: [], tomorrow: [], this_week: [], later: [], completed: [] }
  const today = getLocalDateISO(now)
  const tomorrow = addDays(today, 1)
  const weekLimit = addDays(today, 7)

  for (const task of tasks) {
    if (task.status === 'completed') {
      result.completed.push(task)
      continue
    }

    if (!task.due_date) {
      result.later.push(task)
      continue
    }

    const dueDate = task.due_date.slice(0, 10)
    if (dueDate < today) {
      result.overdue.push(task)
    } else if (dueDate === today) {
      result.today.push(task)
    } else if (dueDate === tomorrow) {
      result.tomorrow.push(task)
    } else if (dueDate <= weekLimit) {
      result.this_week.push(task)
    } else {
      result.later.push(task)
    }
  }

  return result
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/task-buckets.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/task-buckets.ts tests/unit/task-buckets.test.ts
git commit -m "feat: bucketizeTasks para agrupamento da central de tarefas"
```

---

## Task 12: Componente `<TaskFormDialog>` (criar/editar tarefa)

**Files:**
- Create: `src/components/tasks/task-form-dialog.tsx`
- Test: `tests/unit/task-form-dialog.test.tsx`

**Interfaces:**
- Produces: `<TaskFormDialog>`, tipos `TaskFormValues`, `TaskType`, `TaskPriority`.
- Consumido por: Central de Tarefas (Task 14), Agenda (Task 16), páginas de detalhe (Tasks 18-19).

Componente inteiramente agnóstico de entidade: não conhece lead/contato/empresa/negócio. Quem o usa
decide o que fazer com os valores no `onSubmit` (inclusive mesclar os FKs de relacionamento antes de
chamar `createTask`/`updateTask`) — assim o mesmo componente serve para os cinco pontos de entrada
sem nenhuma variação de props por entidade.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/task-form-dialog.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskFormDialog } from '@/components/tasks/task-form-dialog'

const owners = [{ id: 'user-1', name: 'Ana' }]

describe('TaskFormDialog', () => {
  it('exige um título antes de submeter', async () => {
    const onSubmit = vi.fn()
    render(<TaskFormDialog open owners={owners} onOpenChange={vi.fn()} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    expect(await screen.findByText('Informe um título.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submete os valores preenchidos e fecha o diálogo', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true })
    const onOpenChange = vi.fn()
    render(<TaskFormDialog open owners={owners} onOpenChange={onOpenChange} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByLabelText('Título'), 'Ligar para o cliente')
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'call')
    await userEvent.selectOptions(screen.getByLabelText('Prioridade'), 'high')
    // `userEvent.type` não é confiável em `<input type="date">`/`<input type="time">` no jsdom
    // (a simulação de digitação tecla-a-tecla não replica o comportamento real do browser nesses
    // tipos de input) — `fireEvent.change` seta o valor direto, que é como o resto da suíte deste
    // projeto ainda não testa esses inputs, mas é o padrão recomendado por Testing Library para
    // date/time no jsdom.
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-09-10' } })
    fireEvent.change(screen.getByLabelText('Horário'), { target: { value: '14:00' } })
    await userEvent.selectOptions(screen.getByLabelText('Responsável'), 'user-1')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Ligar para o cliente', type: 'call', priority: 'high', dueDate: '2026-09-10', dueTime: '14:00', ownerId: 'user-1',
    })))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('mostra o erro devolvido por onSubmit sem fechar o diálogo', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: 'Falha ao salvar' })
    const onOpenChange = vi.fn()
    render(<TaskFormDialog open owners={owners} onOpenChange={onOpenChange} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByLabelText('Título'), 'Tarefa qualquer')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))

    expect(await screen.findByText('Falha ao salvar')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('pré-preenche valores iniciais (modo edição)', () => {
    render(
      <TaskFormDialog
        open owners={owners} onOpenChange={vi.fn()} onSubmit={vi.fn()}
        initialValues={{ title: 'Reunião existente', type: 'meeting' }}
        title="Editar tarefa"
      />
    )
    expect(screen.getByText('Editar tarefa')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveValue('Reunião existente')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/task-form-dialog.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar o componente**

```tsx
// src/components/tasks/task-form-dialog.tsx
'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export type TaskType = 'call' | 'whatsapp' | 'email' | 'meeting' | 'follow_up' | 'general' | 'other'
export type TaskPriority = 'low' | 'medium' | 'high'

export type TaskFormValues = {
  title: string
  type: TaskType
  ownerId: string | null
  dueDate: string
  dueTime: string
  priority: TaskPriority
  description: string
}

const TASK_TYPE_LABELS: Record<TaskType, string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião',
  follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}

const PRIORITY_LABELS: Record<TaskPriority, string> = { low: 'Baixa', medium: 'Média', high: 'Alta' }

const EMPTY_VALUES: TaskFormValues = {
  title: '', type: 'general', ownerId: null, dueDate: '', dueTime: '', priority: 'medium', description: '',
}

export function TaskFormDialog({
  open, onOpenChange, owners, initialValues, onSubmit, title = 'Nova tarefa',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owners: { id: string; name: string }[]
  initialValues?: Partial<TaskFormValues>
  onSubmit: (values: TaskFormValues) => Promise<{ ok: true } | { ok: false; message: string }>
  title?: string
}) {
  const [values, setValues] = useState<TaskFormValues>({ ...EMPTY_VALUES, ...initialValues })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function update<K extends keyof TaskFormValues>(key: K, value: TaskFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!values.title.trim()) { setError('Informe um título.'); return }
    setSubmitting(true)
    const result = await onSubmit(values)
    setSubmitting(false)
    if (!result.ok) { setError(result.message); return }
    setError('')
    setValues(EMPTY_VALUES)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="task-title" className="block text-xs text-gray-500">Título</label>
            <input
              id="task-title" value={values.title} onChange={(e) => update('title', e.target.value)}
              className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-type" className="block text-xs text-gray-500">Tipo</label>
              <select
                id="task-type" value={values.type} onChange={(e) => update('type', e.target.value as TaskType)}
                className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
              >
                {Object.entries(TASK_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="task-priority" className="block text-xs text-gray-500">Prioridade</label>
              <select
                id="task-priority" value={values.priority} onChange={(e) => update('priority', e.target.value as TaskPriority)}
                className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
              >
                {Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-due-date" className="block text-xs text-gray-500">Data</label>
              <input
                id="task-due-date" type="date" value={values.dueDate} onChange={(e) => update('dueDate', e.target.value)}
                className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="task-due-time" className="block text-xs text-gray-500">Horário</label>
              <input
                id="task-due-time" type="time" value={values.dueTime} onChange={(e) => update('dueTime', e.target.value)}
                className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="task-owner" className="block text-xs text-gray-500">Responsável</label>
            <select
              id="task-owner" value={values.ownerId ?? ''} onChange={(e) => update('ownerId', e.target.value || null)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            >
              <option value="">Sem responsável</option>
              {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="task-description" className="block text-xs text-gray-500">Descrição</label>
            <textarea
              id="task-description" value={values.description} onChange={(e) => update('description', e.target.value)}
              rows={2} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
            />
          </div>
          {error && <p className="text-xs text-danger-600">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {submitting ? 'Salvando...' : 'Salvar tarefa'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/task-form-dialog.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/tasks/task-form-dialog.tsx tests/unit/task-form-dialog.test.tsx
git commit -m "feat: componente TaskFormDialog para criar/editar tarefa"
```

---

## Task 13: Componente `<TaskCompleteDialog>` (concluir + oferecer próxima tarefa)

**Files:**
- Create: `src/components/tasks/task-complete-dialog.tsx`
- Test: `tests/unit/task-complete-dialog.test.tsx`

**Interfaces:**
- Consumido por: Central de Tarefas (Task 14), páginas de detalhe (Tasks 18-19).

Implementa a seção 16: "ao concluir uma tarefa comercial, facilitar imediatamente a criação do
próximo follow-up". Resultado/observações são sempre opcionais.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/task-complete-dialog.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskCompleteDialog } from '@/components/tasks/task-complete-dialog'

describe('TaskCompleteDialog', () => {
  it('conclui sem preencher resultado/observações', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: true })
    render(<TaskCompleteDialog open onOpenChange={vi.fn()} onComplete={onComplete} onCreateNext={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('', ''))
    expect(await screen.findByText('Tarefa concluída.')).toBeInTheDocument()
  })

  it('conclui com resultado e observações preenchidos', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: true })
    render(<TaskCompleteDialog open onOpenChange={vi.fn()} onComplete={onComplete} onCreateNext={vi.fn()} />)
    await userEvent.type(screen.getByLabelText(/resultado/i), 'Atendeu')
    await userEvent.type(screen.getByLabelText(/observações/i), 'Vai reagendar')
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith('Atendeu', 'Vai reagendar'))
  })

  it('mostra erro sem avançar quando onComplete falha', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: false, message: 'Falha ao concluir' })
    render(<TaskCompleteDialog open onOpenChange={vi.fn()} onComplete={onComplete} onCreateNext={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    expect(await screen.findByText('Falha ao concluir')).toBeInTheDocument()
    expect(screen.queryByText('Tarefa concluída.')).not.toBeInTheDocument()
  })

  it('oferece criar a próxima tarefa depois de concluir', async () => {
    const onComplete = vi.fn().mockResolvedValue({ ok: true })
    const onCreateNext = vi.fn()
    const onOpenChange = vi.fn()
    render(<TaskCompleteDialog open onOpenChange={onOpenChange} onComplete={onComplete} onCreateNext={onCreateNext} />)
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await screen.findByText('Tarefa concluída.')
    await userEvent.click(screen.getByRole('button', { name: /criar próxima tarefa/i }))
    expect(onCreateNext).toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/task-complete-dialog.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar o componente**

```tsx
// src/components/tasks/task-complete-dialog.tsx
'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export function TaskCompleteDialog({
  open, onOpenChange, onComplete, onCreateNext,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onComplete: (result: string, observations: string) => Promise<{ ok: true } | { ok: false; message: string }>
  onCreateNext: () => void
}) {
  const [result, setResult] = useState('')
  const [observations, setObservations] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [completed, setCompleted] = useState(false)

  async function handleComplete() {
    setSubmitting(true)
    const outcome = await onComplete(result, observations)
    setSubmitting(false)
    if (!outcome.ok) { setError(outcome.message); return }
    setError('')
    setCompleted(true)
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) { setResult(''); setObservations(''); setCompleted(false); setError('') }
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Concluir tarefa</DialogTitle></DialogHeader>
        {!completed ? (
          <div className="space-y-3">
            <div>
              <label htmlFor="complete-result" className="block text-xs text-gray-500">Resultado (opcional)</label>
              <input
                id="complete-result" value={result} onChange={(e) => setResult(e.target.value)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="complete-observations" className="block text-xs text-gray-500">Observações (opcional)</label>
              <textarea
                id="complete-observations" value={observations} onChange={(e) => setObservations(e.target.value)}
                rows={2} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>
            {error && <p className="text-xs text-danger-600">{error}</p>}
            <DialogFooter>
              <button
                type="button" disabled={submitting} onClick={handleComplete}
                className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {submitting ? 'Concluindo...' : 'Concluir'}
              </button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="text-gray-700">Tarefa concluída.</p>
            <DialogFooter>
              <button
                type="button" onClick={() => handleOpenChange(false)}
                className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => { handleOpenChange(false); onCreateNext() }}
                className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover"
              >
                Criar próxima tarefa
              </button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/task-complete-dialog.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/tasks/task-complete-dialog.tsx tests/unit/task-complete-dialog.test.tsx
git commit -m "feat: componente TaskCompleteDialog com oferta de proxima tarefa"
```

---

## Task 14: Página `/tasks` — Central de Tarefas real

**Files:**
- Modify: `src/app/(app)/tasks/page.tsx`
- Create: `src/app/(app)/tasks/tasks-list-client.tsx`
- Modify: `tests/unit/placeholder-pages.test.tsx` (se existir um teste genérico de placeholders cobrindo `/tasks` — remover essa rota da lista; ver Step 5)
- Test: `tests/unit/tasks-list-client.test.tsx`

**Interfaces:**
- Consumes: `createTask`/`updateTask`/`deleteTask`/`completeTask`/`rescheduleTask` (Task 9),
  `bucketizeTasks` (Task 11), `<TaskFormDialog>` (Task 12), `<TaskCompleteDialog>` (Task 13).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/tasks-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TasksListClient } from '@/app/(app)/tasks/tasks-list-client'

const createTask = vi.fn()
const updateTask = vi.fn()
const deleteTask = vi.fn()
const completeTask = vi.fn()
const rescheduleTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
  deleteTask: (...args: unknown[]) => deleteTask(...args),
  completeTask: (...args: unknown[]) => completeTask(...args),
  rescheduleTask: (...args: unknown[]) => rescheduleTask(...args),
}))
const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: routerRefresh, push: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  tasks: [
    {
      id: 'task-1', title: 'Ligar para Ana', type: 'call' as const, priority: 'high' as const, status: 'pending' as const,
      due_date: '2020-01-01', due_time: null, owner_id: null,
      contact: null, company: null, deal: null, lead: null,
    },
  ],
  owners: [{ id: 'user-1', name: 'Ana' }],
  pipelines: [{ id: 'pipe-1', name: 'Vendas' }],
}

describe('TasksListClient', () => {
  it('agrupa a tarefa atrasada no bucket "Atrasadas"', () => {
    render(<TasksListClient {...baseProps} />)
    expect(screen.getByText('Atrasadas')).toBeInTheDocument()
    expect(screen.getByText('Ligar para Ana')).toBeInTheDocument()
  })

  it('criar uma nova tarefa chama createTask', async () => {
    createTask.mockResolvedValue({ ok: true, data: { id: 'task-2' } })
    render(<TasksListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /nova tarefa/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Nova tarefa')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({ title: 'Nova tarefa' })))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('concluir uma tarefa chama completeTask com o id certo', async () => {
    completeTask.mockResolvedValue({ ok: true, data: {} })
    render(<TasksListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /concluir/i }))
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await waitFor(() => expect(completeTask).toHaveBeenCalledWith('task-1', '', ''))
  })

  it('excluir uma tarefa pede confirmação e chama deleteTask', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deleteTask.mockResolvedValue({ ok: true, data: null })
    render(<TasksListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir/i }))
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith('task-1'))
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/tasks-list-client.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar `tasks-list-client.tsx`**

```tsx
// src/app/(app)/tasks/tasks-list-client.tsx
'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createTask, updateTask, deleteTask, completeTask, rescheduleTask } from '@/server/tasks.actions'
import { TaskFormDialog, type TaskFormValues } from '@/components/tasks/task-form-dialog'
import { TaskCompleteDialog } from '@/components/tasks/task-complete-dialog'
import { bucketizeTasks, type TaskBucket } from '@/lib/task-buckets'

type RelatedTo = { leadId?: string | null; contactId?: string | null; companyId?: string | null; dealId?: string | null }
type TaskRow = {
  id: string
  title: string
  type: 'call' | 'whatsapp' | 'email' | 'meeting' | 'follow_up' | 'general' | 'other'
  priority: 'low' | 'medium' | 'high'
  status: 'pending' | 'completed'
  due_date: string | null
  due_time: string | null
  owner_id: string | null
  contact: { id: string; name: string } | null
  company: { id: string; name: string } | null
  deal: { id: string; title: string; pipeline_id: string } | null
  lead: { id: string; name: string } | null
}

const BUCKET_LABELS: Record<TaskBucket, string> = {
  overdue: 'Atrasadas', today: 'Hoje', tomorrow: 'Amanhã', this_week: 'Esta semana', later: 'Futuras', completed: 'Concluídas',
}
const BUCKET_ORDER: TaskBucket[] = ['overdue', 'today', 'tomorrow', 'this_week', 'later', 'completed']

const TYPE_LABELS: Record<TaskRow['type'], string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião', follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}
const PRIORITY_LABELS: Record<TaskRow['priority'], string> = { low: 'Baixa', medium: 'Média', high: 'Alta' }

function relatedLabel(task: TaskRow): string | null {
  return task.contact?.name ?? task.company?.name ?? task.deal?.title ?? task.lead?.name ?? null
}

export function TasksListClient({
  organizationId, tasks, owners, pipelines,
}: {
  organizationId: string
  tasks: TaskRow[]
  owners: { id: string; name: string }[]
  pipelines: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [ownerFilter, setOwnerFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  const [pipelineFilter, setPipelineFilter] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<TaskRow | null>(null)
  const [pendingRelatedTo, setPendingRelatedTo] = useState<RelatedTo>({})
  const [completingTask, setCompletingTask] = useState<TaskRow | null>(null)
  const [reschedulingId, setReschedulingId] = useState<string | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleTime, setRescheduleTime] = useState('')
  const [actionError, setActionError] = useState('')

  const filtered = tasks.filter((task) => {
    if (ownerFilter && task.owner_id !== ownerFilter) return false
    if (typeFilter && task.type !== typeFilter) return false
    if (priorityFilter && task.priority !== priorityFilter) return false
    if (pipelineFilter && task.deal?.pipeline_id !== pipelineFilter) return false
    return true
  })

  const buckets = useMemo(() => bucketizeTasks(filtered), [filtered])

  function openCreateDialog(relatedTo: RelatedTo = {}) {
    setEditingTask(null)
    setPendingRelatedTo(relatedTo)
    setDialogOpen(true)
  }

  function openEditDialog(task: TaskRow) {
    setEditingTask(task)
    setPendingRelatedTo({})
    setDialogOpen(true)
  }

  async function handleSubmit(values: TaskFormValues) {
    const input = {
      title: values.title, type: values.type, priority: values.priority,
      owner_id: values.ownerId, description: values.description || undefined,
      due_date: values.dueDate || undefined, due_time: values.dueTime || undefined,
      lead_id: pendingRelatedTo.leadId, contact_id: pendingRelatedTo.contactId,
      company_id: pendingRelatedTo.companyId, deal_id: pendingRelatedTo.dealId,
    }
    const result = editingTask
      ? await updateTask(editingTask.id, { title: input.title, type: input.type, priority: input.priority, owner_id: input.owner_id, description: input.description })
      : await createTask(organizationId, input)
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleComplete(result: string, observations: string) {
    if (!completingTask) return { ok: false as const, message: 'Nenhuma tarefa selecionada.' }
    const outcome = await completeTask(completingTask.id, result, observations)
    if (!outcome.ok) return { ok: false as const, message: outcome.message }
    router.refresh()
    return { ok: true as const }
  }

  function handleCreateNextFromCompleted() {
    if (!completingTask) return
    openCreateDialog({
      leadId: completingTask.lead?.id, contactId: completingTask.contact?.id,
      companyId: completingTask.company?.id, dealId: completingTask.deal?.id,
    })
  }

  async function handleDelete(taskId: string) {
    if (!window.confirm('Excluir esta tarefa?')) return
    const result = await deleteTask(taskId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleReschedule(taskId: string) {
    if (!rescheduleDate) return
    const result = await rescheduleTask(taskId, rescheduleDate, rescheduleTime || undefined)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    setReschedulingId(null)
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filtrar por responsável" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todos os responsáveis</option>
            {owners.map((owner) => <option key={owner.id} value={owner.id}>{owner.name}</option>)}
          </select>
          <select aria-label="Filtrar por tipo" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todos os tipos</option>
            {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Filtrar por prioridade" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todas as prioridades</option>
            {Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select aria-label="Filtrar por pipeline" value={pipelineFilter} onChange={(e) => setPipelineFilter(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1.5 text-sm">
            <option value="">Todos os pipelines</option>
            {pipelines.map((pipeline) => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}
          </select>
        </div>
        <button type="button" onClick={() => openCreateDialog()} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
          + Nova tarefa
        </button>
      </div>

      {actionError && <p className="text-xs text-danger-600">{actionError}</p>}

      {BUCKET_ORDER.map((bucket) => (
        <section key={bucket}>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">{BUCKET_LABELS[bucket]}</h2>
          {buckets[bucket].length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 p-4 text-center text-xs text-gray-400">Nenhuma tarefa.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {buckets[bucket].map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <div>
                    <p className="font-medium text-gray-900">{task.title}</p>
                    <p className="text-xs text-gray-500">
                      {TYPE_LABELS[task.type]} · {PRIORITY_LABELS[task.priority]}
                      {task.due_date && ` · ${task.due_date}${task.due_time ? ` ${task.due_time.slice(0, 5)}` : ''}`}
                      {relatedLabel(task) && ` · ${relatedLabel(task)}`}
                    </p>
                    {reschedulingId === task.id && (
                      <div className="mt-2 flex items-center gap-2">
                        <input type="date" aria-label="Nova data" value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-xs" />
                        <input type="time" aria-label="Novo horário" value={rescheduleTime} onChange={(e) => setRescheduleTime(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-xs" />
                        <button type="button" onClick={() => handleReschedule(task.id)} className="rounded-md bg-accent px-2 py-1 text-xs font-medium text-white">Salvar</button>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {task.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => setCompletingTask(task)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">Concluir</button>
                        <button type="button" onClick={() => setReschedulingId(reschedulingId === task.id ? null : task.id)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">Reagendar</button>
                        <button type="button" onClick={() => openEditDialog(task)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">Editar</button>
                      </>
                    )}
                    <button type="button" onClick={() => handleDelete(task.id)} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-danger-600 hover:bg-danger-50">Excluir</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <TaskFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        owners={owners}
        title={editingTask ? 'Editar tarefa' : 'Nova tarefa'}
        initialValues={editingTask ? {
          title: editingTask.title, type: editingTask.type, priority: editingTask.priority, ownerId: editingTask.owner_id,
        } : undefined}
        onSubmit={handleSubmit}
      />

      <TaskCompleteDialog
        open={completingTask !== null}
        onOpenChange={(open) => !open && setCompletingTask(null)}
        onComplete={handleComplete}
        onCreateNext={handleCreateNextFromCompleted}
      />
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste do componente**

Run: `npm run test -- tests/unit/tasks-list-client.test.tsx`
Expected: PASS

- [ ] **Step 5: Substituir a página placeholder**

```tsx
// src/app/(app)/tasks/page.tsx
import { createClient } from '@/lib/supabase/server'
import { TasksListClient } from './tasks-list-client'

export default async function TasksPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: tasksRaw } = await supabase
    .from('tasks')
    .select('*, contacts(id, name), companies(id, name), deals(id, title, pipeline_id), leads(id, name)')
    .eq('organization_id', organizationId)
    .order('due_date', { ascending: true, nullsFirst: false })

  const tasks = (tasksRaw ?? []).map((task) => ({
    id: task.id, title: task.title, type: task.type, priority: task.priority, status: task.status,
    due_date: task.due_date, due_time: task.due_time, owner_id: task.owner_id,
    contact: task.contacts as { id: string; name: string } | null,
    company: task.companies as { id: string; name: string } | null,
    deal: task.deals as { id: string; title: string; pipeline_id: string } | null,
    lead: task.leads as { id: string; name: string } | null,
  }))

  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

  const { data: pipelinesRaw } = await supabase
    .from('pipelines').select('id, name').eq('organization_id', organizationId).order('created_at')

  return <TasksListClient organizationId={organizationId} tasks={tasks as never} owners={owners} pipelines={pipelinesRaw ?? []} />
}
```

- [ ] **Step 6: Remover `/tasks` de `tests/unit/placeholder-pages.test.tsx`**

`TasksPage` virou um Server Component assíncrono que busca dados — não pode mais ser renderizado
sincronamente por `render(<Component />)` nesse teste genérico de placeholders (mesmo motivo pelo
qual `DealsPage`/`PipelinePage` já não aparecem nesta lista desde a Fase 2). Remover a linha de
import `import TasksPage from '@/app/(app)/tasks/page'` e a entrada `{ Component: TasksPage, heading:
/você não tem tarefas/i }` do array `pages`.

```tsx
// tests/unit/placeholder-pages.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import HomePage from '@/app/(app)/page'
import ConversationsPage from '@/app/(app)/conversations/page'
import ReportsPage from '@/app/(app)/reports/page'
import AutomationsPage from '@/app/(app)/automations/page'
import ProductsPage from '@/app/(app)/products/page'

const pages = [
  { Component: HomePage, heading: /sua central de trabalho/i },
  { Component: ConversationsPage, heading: /nenhuma conversa/i },
  { Component: ReportsPage, heading: /seus relatórios vão aparecer aqui/i },
  { Component: AutomationsPage, heading: /nenhuma automação criada/i },
  { Component: ProductsPage, heading: /nenhum produto cadastrado/i },
]

describe('Paginas placeholder', () => {
  it.each(pages)('renderiza um estado vazio informativo', ({ Component, heading }) => {
    render(<Component />)
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
  })
})
```

Note que `CalendarPage` também sai desta lista — a Task 16 (Agenda) faz essa mesma edição pelo mesmo
motivo, então o array acima já reflete o estado depois das duas tasks. Se a Task 16 ainda não rodou
quando esta task rodar, remova só a linha/entrada de `TasksPage` e deixe `CalendarPage` como está
por enquanto.

- [ ] **Step 7: Rodar a suíte completa de unitários afetados**

Run: `npm run test -- tests/unit/tasks-list-client.test.tsx tests/unit/task-form-dialog.test.tsx tests/unit/task-complete-dialog.test.tsx tests/unit/placeholder-pages.test.tsx`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/app/\(app\)/tasks/page.tsx src/app/\(app\)/tasks/tasks-list-client.tsx tests/unit/tasks-list-client.test.tsx tests/unit/placeholder-pages.test.tsx
git commit -m "feat: pagina /tasks com central de tarefas real (buckets, filtros, concluir/reagendar)"
```

---

## Task 15: Componente `<CalendarView>` (dia/semana/mês, sem biblioteca externa)

**Files:**
- Create: `src/components/calendar/calendar-view.tsx`
- Test: `tests/unit/calendar-view.test.tsx`

**Interfaces:**
- Produces: `<CalendarView>`, tipo `CalendarEvent = { id, taskId, title, type, startsAt }`.
- Consumido por: Agenda (Task 16).

Toda a matemática de datas usa apenas `getFullYear()/getMonth()/getDate()` (nunca `toISOString()`) e
lê `startsAt` (o `timestamp` sem fuso de `calendar_events`, Task 5) por fatiamento de string, nunca
via `new Date(startsAt)` — a mesma disciplina estabelecida na Task 1, aplicada aqui porque `startsAt`
não carrega fuso horário nenhum e não deve ser interpretado como se carregasse.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/calendar-view.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarView, type CalendarEvent } from '@/components/calendar/calendar-view'

const events: CalendarEvent[] = [
  { id: 'ev-1', taskId: 'task-1', title: 'Reunião com Ana', type: 'meeting', startsAt: '2026-09-10T14:00:00' },
]

describe('CalendarView', () => {
  it('mês: mostra o evento no dia certo; clicar nele chama onEventClick sem disparar onSlotClick', async () => {
    const onSlotClick = vi.fn()
    const onEventClick = vi.fn()
    render(<CalendarView view="month" referenceDate="2026-09-01" events={events} onSlotClick={onSlotClick} onEventClick={onEventClick} />)
    await userEvent.click(screen.getByText(/reunião com ana/i))
    expect(onEventClick).toHaveBeenCalledWith(events[0])
    expect(onSlotClick).not.toHaveBeenCalled()
  })

  it('mês: clicar numa célula vazia chama onSlotClick com horário padrão 09:00', async () => {
    const onSlotClick = vi.fn()
    render(<CalendarView view="month" referenceDate="2026-09-01" events={[]} onSlotClick={onSlotClick} onEventClick={vi.fn()} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    expect(onSlotClick).toHaveBeenCalledWith('2026-09-15', '09:00')
  })

  it('semana: mostra o evento na coluna/hora certas', () => {
    render(<CalendarView view="week" referenceDate="2026-09-10" events={events} onSlotClick={vi.fn()} onEventClick={vi.fn()} />)
    expect(screen.getByText(/reunião com ana/i)).toBeInTheDocument()
  })

  it('semana: clicar numa célula vazia chama onSlotClick com o horário da linha', async () => {
    const onSlotClick = vi.fn()
    render(<CalendarView view="week" referenceDate="2026-09-10" events={[]} onSlotClick={onSlotClick} onEventClick={vi.fn()} />)
    await userEvent.click(screen.getByLabelText('2026-09-10 9h'))
    expect(onSlotClick).toHaveBeenCalledWith('2026-09-10', '09:00')
  })

  it('dia: mostra só a coluna do dia de referência', () => {
    render(<CalendarView view="day" referenceDate="2026-09-10" events={events} onSlotClick={vi.fn()} onEventClick={vi.fn()} />)
    expect(screen.getByText(/reunião com ana/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('2026-09-11 14h')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/calendar-view.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar o componente**

```tsx
// src/components/calendar/calendar-view.tsx
'use client'

import { Fragment } from 'react'

export type CalendarEvent = { id: string; taskId: string; title: string; type: string; startsAt: string }
export type CalendarViewMode = 'day' | 'week' | 'month'

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7) // 07h–20h

function addDays(dateISO: string, days: number): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  const date = new Date(year, month - 1, day + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function startOfWeek(dateISO: string): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  const weekday = new Date(year, month - 1, day).getDay() // 0 = domingo
  const diffToMonday = weekday === 0 ? -6 : 1 - weekday
  return addDays(dateISO, diffToMonday)
}

function startOfMonthGrid(dateISO: string): string {
  const [year, month] = dateISO.split('-').map(Number)
  return startOfWeek(`${year}-${String(month).padStart(2, '0')}-01`)
}

function formatDayLabel(dateISO: string): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
}

export function CalendarView({
  view, referenceDate, events, onSlotClick, onEventClick,
}: {
  view: CalendarViewMode
  referenceDate: string
  events: CalendarEvent[]
  onSlotClick: (dateISO: string, timeHHMM: string) => void
  onEventClick: (event: CalendarEvent) => void
}) {
  const days = view === 'day'
    ? [referenceDate]
    : view === 'week'
      ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(referenceDate), i))
      : Array.from({ length: 42 }, (_, i) => addDays(startOfMonthGrid(referenceDate), i))

  function eventsOn(dateISO: string) {
    return events.filter((event) => event.startsAt.slice(0, 10) === dateISO)
  }

  if (view === 'month') {
    const referenceMonth = Number(referenceDate.split('-')[1])
    return (
      <div className="grid grid-cols-7 gap-px rounded-lg border border-gray-200 bg-gray-200 text-sm">
        {days.map((dateISO) => {
          const inMonth = Number(dateISO.split('-')[1]) === referenceMonth
          return (
            <div
              key={dateISO}
              role="button"
              tabIndex={0}
              aria-label={dateISO}
              onClick={() => onSlotClick(dateISO, '09:00')}
              className={`min-h-24 cursor-pointer bg-white p-1 ${inMonth ? '' : 'opacity-40'}`}
            >
              <p className="text-xs text-gray-500">{Number(dateISO.split('-')[2])}</p>
              {eventsOn(dateISO).map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onEventClick(event) }}
                  className="mt-1 block w-full truncate rounded bg-accent-soft px-1 text-left text-[11px] text-accent"
                >
                  {event.startsAt.slice(11, 16)} {event.title}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <div className="grid" style={{ gridTemplateColumns: `4rem repeat(${days.length}, minmax(8rem, 1fr))` }}>
        <div className="border-b border-r border-gray-200 bg-gray-50" />
        {days.map((dateISO) => (
          <div key={dateISO} className="border-b border-r border-gray-200 bg-gray-50 p-2 text-center text-xs font-medium text-gray-700">
            {formatDayLabel(dateISO)}
          </div>
        ))}
        {HOURS.map((hour) => (
          <Fragment key={`row-${hour}`}>
            <div className="border-b border-r border-gray-200 p-1 text-right text-[11px] text-gray-400">{String(hour).padStart(2, '0')}h</div>
            {days.map((dateISO) => (
              <div
                key={`${dateISO}-${hour}`}
                role="button"
                tabIndex={0}
                aria-label={`${dateISO} ${hour}h`}
                onClick={() => onSlotClick(dateISO, `${String(hour).padStart(2, '0')}:00`)}
                className="min-h-10 cursor-pointer border-b border-r border-gray-100 p-1"
              >
                {eventsOn(dateISO).filter((event) => Number(event.startsAt.slice(11, 13)) === hour).map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onEventClick(event) }}
                    className="block w-full truncate rounded bg-accent-soft px-1 text-left text-[11px] text-accent"
                  >
                    {event.title}
                  </button>
                ))}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/calendar-view.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/calendar/calendar-view.tsx tests/unit/calendar-view.test.tsx
git commit -m "feat: componente CalendarView com visoes dia/semana/mes sem biblioteca externa"
```

---

## Task 16: Página `/calendar` — Agenda real

**Files:**
- Modify: `src/app/(app)/calendar/page.tsx`
- Create: `src/app/(app)/calendar/calendar-client.tsx`
- Modify: `tests/unit/placeholder-pages.test.tsx`
- Test: `tests/unit/calendar-client.test.tsx`

**Interfaces:**
- Consumes: `<CalendarView>` (Task 15), `<TaskFormDialog>` (Task 12), `createTask`/`updateTask`
  (Task 9).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/calendar-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarClient } from '@/app/(app)/calendar/calendar-client'

const createTask = vi.fn()
const updateTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
}))
const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: routerRefresh, push: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  events: [{ id: 'ev-1', taskId: 'task-1', title: 'Reunião com Ana', type: 'meeting' as const, startsAt: '2026-09-10T14:00:00' }],
  tasksById: { 'task-1': { title: 'Reunião com Ana', type: 'meeting' as const, priority: 'medium' as const, owner_id: null } },
  owners: [{ id: 'user-1', name: 'Ana' }],
  initialReferenceDate: '2026-09-01',
}

describe('CalendarClient', () => {
  it('clicar num slot vazio e submeter cria uma tarefa com a data/hora do slot', async () => {
    createTask.mockResolvedValue({ ok: true, data: { id: 'task-2' } })
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    await userEvent.type(screen.getByLabelText('Título'), 'Novo evento')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Novo evento', due_date: '2026-09-15', due_time: '09:00',
    })))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('clicar num evento existente abre a tarefa de origem para edição', async () => {
    updateTask.mockResolvedValue({ ok: true, data: {} })
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByText('Reunião com Ana'))
    expect(screen.getByLabelText('Título')).toHaveValue('Reunião com Ana')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith('task-1', expect.objectContaining({ title: 'Reunião com Ana' })))
  })

  it('alterna entre visualizações dia/semana/mês', async () => {
    render(<CalendarClient {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Mês', pressed: true })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Dia' }))
    expect(screen.getByRole('button', { name: 'Dia', pressed: true })).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/calendar-client.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar `calendar-client.tsx`**

```tsx
// src/app/(app)/calendar/calendar-client.tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarView, type CalendarEvent, type CalendarViewMode } from '@/components/calendar/calendar-view'
import { TaskFormDialog, type TaskFormValues, type TaskType, type TaskPriority } from '@/components/tasks/task-form-dialog'
import { createTask, updateTask } from '@/server/tasks.actions'

type TaskSummary = { title: string; type: TaskType; priority: TaskPriority; owner_id: string | null }

function toISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function shiftDate(view: CalendarViewMode, dateISO: string, direction: 1 | -1): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  if (view === 'day') return toISO(new Date(year, month - 1, day + direction))
  if (view === 'week') return toISO(new Date(year, month - 1, day + direction * 7))
  return toISO(new Date(year, month - 1 + direction, 1))
}

const VIEW_LABELS: { mode: CalendarViewMode; label: string }[] = [
  { mode: 'day', label: 'Dia' }, { mode: 'week', label: 'Semana' }, { mode: 'month', label: 'Mês' },
]

export function CalendarClient({
  organizationId, events, tasksById, owners, initialReferenceDate,
}: {
  organizationId: string
  events: CalendarEvent[]
  tasksById: Record<string, TaskSummary>
  owners: { id: string; name: string }[]
  initialReferenceDate: string
}) {
  const router = useRouter()
  const [view, setView] = useState<CalendarViewMode>('month')
  const [referenceDate, setReferenceDate] = useState(initialReferenceDate)
  const [createPrefill, setCreatePrefill] = useState<{ dueDate: string; dueTime: string } | null>(null)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null)

  function handleSlotClick(dateISO: string, timeHHMM: string) {
    setEditingTaskId(null)
    setCreatePrefill({ dueDate: dateISO, dueTime: timeHHMM })
  }

  function handleEventClick(event: CalendarEvent) {
    setCreatePrefill(null)
    setEditingTaskId(event.taskId)
  }

  async function handleSubmit(values: TaskFormValues) {
    if (editingTaskId) {
      const result = await updateTask(editingTaskId, {
        title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
        description: values.description || undefined,
      })
      if (!result.ok) return { ok: false as const, message: result.message }
      router.refresh()
      return { ok: true as const }
    }

    const result = await createTask(organizationId, {
      title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
      description: values.description || undefined, due_date: values.dueDate, due_time: values.dueTime,
    })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  const dialogOpen = createPrefill !== null || editingTaskId !== null
  const editingSummary = editingTaskId ? tasksById[editingTaskId] : null

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setReferenceDate(shiftDate(view, referenceDate, -1))} className="rounded-md border border-gray-200 px-2 py-1 text-sm text-gray-700 hover:bg-gray-50">
            ← Anterior
          </button>
          <button type="button" onClick={() => setReferenceDate(toISO(new Date()))} className="rounded-md border border-gray-200 px-2 py-1 text-sm text-gray-700 hover:bg-gray-50">
            Hoje
          </button>
          <button type="button" onClick={() => setReferenceDate(shiftDate(view, referenceDate, 1))} className="rounded-md border border-gray-200 px-2 py-1 text-sm text-gray-700 hover:bg-gray-50">
            Próximo →
          </button>
        </div>
        <div className="flex items-center gap-1">
          {VIEW_LABELS.map(({ mode, label }) => (
            <button
              key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${view === mode ? 'bg-accent text-white' : 'border border-gray-200 text-gray-700 hover:bg-gray-50'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <CalendarView view={view} referenceDate={referenceDate} events={events} onSlotClick={handleSlotClick} onEventClick={handleEventClick} />

      <TaskFormDialog
        open={dialogOpen}
        onOpenChange={(open) => { if (!open) { setCreatePrefill(null); setEditingTaskId(null) } }}
        owners={owners}
        title={editingTaskId ? 'Editar tarefa' : 'Novo evento'}
        initialValues={editingTaskId && editingSummary
          ? { title: editingSummary.title, type: editingSummary.type, priority: editingSummary.priority, ownerId: editingSummary.owner_id }
          : createPrefill
            ? { dueDate: createPrefill.dueDate, dueTime: createPrefill.dueTime }
            : undefined}
        onSubmit={handleSubmit}
      />
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste do componente**

Run: `npm run test -- tests/unit/calendar-client.test.tsx`
Expected: PASS

- [ ] **Step 5: Substituir a página placeholder**

```tsx
// src/app/(app)/calendar/page.tsx
import { createClient } from '@/lib/supabase/server'
import { CalendarClient } from './calendar-client'

function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default async function CalendarPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: eventsRaw } = await supabase
    .from('calendar_events').select('id, task_id, title, type, starts_at').eq('organization_id', organizationId).order('starts_at')
  const events = (eventsRaw ?? []).map((event) => ({
    id: event.id, taskId: event.task_id, title: event.title, type: event.type, startsAt: String(event.starts_at),
  }))

  const { data: tasksRaw } = await supabase
    .from('tasks').select('id, title, type, priority, owner_id').eq('organization_id', organizationId).not('due_time', 'is', null)
  const tasksById = Object.fromEntries((tasksRaw ?? []).map((task) => [task.id, {
    title: task.title, type: task.type, priority: task.priority, owner_id: task.owner_id,
  }]))

  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

  return (
    <CalendarClient
      organizationId={organizationId}
      events={events as never}
      tasksById={tasksById as never}
      owners={owners}
      initialReferenceDate={todayISO()}
    />
  )
}
```

- [ ] **Step 6: Remover `/calendar` de `tests/unit/placeholder-pages.test.tsx`**

Mesmo motivo da Task 14: `CalendarPage` virou um Server Component assíncrono. Remover a linha de
import `import CalendarPage from '@/app/(app)/calendar/page'` e a entrada `{ Component: CalendarPage,
heading: /sua agenda está vazia/i }` do array `pages` (se a Task 14 já rodou, o arquivo já está sem
`TasksPage` — aplique esta mesma remoção só para `CalendarPage`, deixando o restante como está).

- [ ] **Step 7: Rodar a suíte completa de unitários afetados**

Run: `npm run test -- tests/unit/calendar-client.test.tsx tests/unit/calendar-view.test.tsx tests/unit/placeholder-pages.test.tsx`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add src/app/\(app\)/calendar/page.tsx src/app/\(app\)/calendar/calendar-client.tsx tests/unit/calendar-client.test.tsx tests/unit/placeholder-pages.test.tsx
git commit -m "feat: pagina /calendar com agenda real (dia/semana/mes, criar evento, editar tarefa)"
```

---

## Task 17: Command palette "Criar tarefa" + Timeline descreve eventos de tarefa/atividade

**Files:**
- Modify: `src/components/layout/command-palette.tsx`
- Modify: `src/app/(app)/tasks/tasks-list-client.tsx`
- Modify: `src/components/timeline/timeline.tsx`
- Modify: `tests/unit/timeline.test.tsx`
- Test: `tests/unit/command-palette.test.tsx` (criar se não existir; se já existir um teste do
  command palette, adicionar os casos abaixo a ele em vez de recriar o arquivo)

**Interfaces:**
- Consumes: `bucketizeTasks`/rota `/tasks?new=1` (Task 14).

- [ ] **Step 1: Estender o teste existente do command palette (falha primeiro)**

`tests/unit/command-palette.test.tsx` já existe com testes para as ações de criar lead/negócio.
Adicionar mais um `it` dentro do `describe('CommandPalette', ...)` existente, seguindo exatamente o
mesmo padrão dos dois últimos testes do arquivo:

```tsx
// tests/unit/command-palette.test.tsx — adicionar como último `it` dentro do describe existente:
  it('lista a ação de criar tarefa e navega com o parâmetro new=1', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Criar tarefa')
    await userEvent.click(screen.getByText('Criar tarefa'))

    expect(push).toHaveBeenCalledWith('/tasks?new=1')
  })
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/command-palette.test.tsx`
Expected: FAIL ("Criar tarefa" não existe nas ações)

- [ ] **Step 3: Adicionar a ação ao command palette**

```tsx
// src/components/layout/command-palette.tsx
// No array CREATE_ACTIONS, adicionar a nova entrada:
const CREATE_ACTIONS = [
  { label: 'Criar lead', href: '/leads?new=1' },
  { label: 'Criar contato', href: '/contacts?new=1' },
  { label: 'Criar empresa', href: '/companies?new=1' },
  { label: 'Criar negócio', href: '/deals?new=1' },
  { label: 'Criar tarefa', href: '/tasks?new=1' },
]
```

- [ ] **Step 4: Fazer `tasks-list-client.tsx` reagir a `?new=1`, igual `deals-list-client.tsx` reage**

```tsx
// src/app/(app)/tasks/tasks-list-client.tsx
// Adicionar aos imports:
import { useEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

// Substituir a linha `const router = useRouter()` por:
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

// Adicionar logo após os useState existentes:
  const newParam = searchParams.get('new')
  const [seenNewParam, setSeenNewParam] = useState<string | null | undefined>(undefined)
  if (newParam !== seenNewParam) {
    setSeenNewParam(newParam)
    if (newParam === '1') openCreateDialog()
  }

  useEffect(() => {
    if (newParam !== '1') return
    const params = new URLSearchParams(searchParams.toString())
    params.delete('new')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [newParam, searchParams, pathname, router])
```

`openCreateDialog` já existe no componente (Task 14) — só precisa ser chamada antes de ser definida
na ordem de leitura do arquivo, o que é seguro em JavaScript porque `function openCreateDialog(...)`
é uma function declaration (hoisted), não uma arrow function atribuída a `const`.

- [ ] **Step 5: Escrever o teste do novo caso em `tasks-list-client.test.tsx`**

```tsx
// tests/unit/tasks-list-client.test.tsx — adicionar ao mock de next/navigation um useSearchParams
// controlável, e um novo teste:

// Substituir o mock de next/navigation por:
let searchParamsValue = new URLSearchParams()
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: vi.fn(), replace: routerReplace }),
  useSearchParams: () => searchParamsValue,
  usePathname: () => '/tasks',
}))

// Novo teste dentro de describe('TasksListClient', ...):
  it('abre o diálogo de criação automaticamente quando a URL tem ?new=1', () => {
    searchParamsValue = new URLSearchParams('new=1')
    render(<TasksListClient {...baseProps} />)
    expect(screen.getByText('Nova tarefa')).toBeInTheDocument()
    searchParamsValue = new URLSearchParams()
  })
```

- [ ] **Step 6: Rodar os testes de tarefas e command palette**

Run: `npm run test -- tests/unit/tasks-list-client.test.tsx tests/unit/command-palette.test.tsx`
Expected: PASS

- [ ] **Step 7: Estender `describeActivity` no Timeline**

```tsx
// src/components/timeline/timeline.tsx
// Substituir a função describeActivity inteira por:
function describeActivity(item: ActivityItem): string {
  switch (item.event_type) {
    case 'created': return 'Registro criado'
    case 'owner_changed': return 'Responsável alterado'
    case 'status_changed': return `Registro mudou o status de "${item.payload.old_value}" para "${item.payload.new_value}"`
    case 'tag_added': return 'Tag adicionada'
    case 'tag_removed': return 'Tag removida'
    case 'converted': return 'Convertido em contato'
    case 'field_changed': return 'Campo atualizado'
    case 'stage_changed': return 'Negócio mudou de etapa'
    case 'task_created': {
      const due = item.payload.due_date ? ` — ${item.payload.due_date}${item.payload.due_time ? ` ${String(item.payload.due_time).slice(0, 5)}` : ''}` : ''
      return `Tarefa criada: "${item.payload.title}"${due}`
    }
    case 'task_completed': return `Tarefa concluída: "${item.payload.title}"`
    case 'activity_logged': return item.payload.result ? `Atividade registrada: ${item.payload.result}` : 'Atividade registrada'
    default: return 'Atividade registrada'
  }
}
```

- [ ] **Step 8: Escrever os testes dos novos eventos em `timeline.test.tsx`**

```tsx
// tests/unit/timeline.test.tsx — adicionar dentro de describe('Timeline', ...):
  it('descreve o evento task_created com título e prazo', () => {
    const activityLog = [{ id: 'a1', event_type: 'task_created', payload: { title: 'Ligar', due_date: '2026-09-10', due_time: '14:00:00' }, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Tarefa criada: "Ligar" — 2026-09-10 14:00')).toBeInTheDocument()
  })

  it('descreve o evento task_completed', () => {
    const activityLog = [{ id: 'a1', event_type: 'task_completed', payload: { title: 'Ligar' }, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Tarefa concluída: "Ligar"')).toBeInTheDocument()
  })

  it('descreve o evento activity_logged com o resultado quando presente', () => {
    const activityLog = [{ id: 'a1', event_type: 'activity_logged', payload: { result: 'Atendeu e agendou reunião' }, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Atividade registrada: Atendeu e agendou reunião')).toBeInTheDocument()
  })

  it('descreve o evento activity_logged sem resultado', () => {
    const activityLog = [{ id: 'a1', event_type: 'activity_logged', payload: {}, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Atividade registrada')).toBeInTheDocument()
  })
```

- [ ] **Step 9: Rodar o teste do Timeline**

Run: `npm run test -- tests/unit/timeline.test.tsx`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add src/components/layout/command-palette.tsx src/app/\(app\)/tasks/tasks-list-client.tsx src/components/timeline/timeline.tsx tests/unit/timeline.test.tsx tests/unit/command-palette.test.tsx tests/unit/tasks-list-client.test.tsx
git commit -m "feat: criar tarefa pelo command palette e timeline descreve eventos de tarefa/atividade"
```

---

## Task 18: Entrada de Tarefas/Atividades em Lead e Contato

**Files:**
- Create: `src/components/tasks/entity-tasks-panel.tsx`
- Create: `tests/unit/entity-tasks-panel.test.tsx`
- Create: `src/components/tasks/activity-form-dialog.tsx`
- Create: `tests/unit/activity-form-dialog.test.tsx`
- Modify: `src/app/(app)/leads/[id]/page.tsx`
- Modify: `src/app/(app)/leads/[id]/lead-detail-client.tsx`
- Modify: `tests/unit/lead-detail-client.test.tsx`
- Modify: `src/app/(app)/contacts/[id]/page.tsx`
- Modify: `src/app/(app)/contacts/[id]/contact-detail-client.tsx`
- Modify: `tests/unit/contact-detail-client.test.tsx`

**Interfaces:**
- Consumes: `<TaskFormDialog>` (Task 12), `<TaskCompleteDialog>` (Task 13), `createTask`/`updateTask`/
  `completeTask` (Task 9), `createActivity` (Task 10).
- Produces: `<EntityTasksPanel>`, `<ActivityFormDialog>` — reaproveitados pela Task 19 (Empresa e
  Negócio) sem nenhuma mudança.

Substitui os botões "Ligar"/"Agendar" (hoje `disabled title="Em breve"` em Lead e Contato) por
atalhos reais de criação de tarefa (`type: 'call'` e `type: 'meeting'` respectivamente) — é exatamente
o tipo de ação que essas duas fases (Fase 1 e Fase 3) previram um placeholder à espera desta fase.

- [ ] **Step 1: Escrever o teste de `<EntityTasksPanel>` (falha primeiro)**

```tsx
// tests/unit/entity-tasks-panel.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EntityTasksPanel, type EntityOpenTask } from '@/components/tasks/entity-tasks-panel'

const tasks: EntityOpenTask[] = [{ id: 't1', title: 'Ligar para o cliente', type: 'call', due_date: '2026-09-10', due_time: '14:00:00' }]

describe('EntityTasksPanel', () => {
  it('mostra as tarefas abertas', () => {
    render(<EntityTasksPanel tasks={tasks} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    expect(screen.getByText(/ligar para o cliente/i)).toBeInTheDocument()
  })

  it('mostra estado vazio quando não há tarefas abertas', () => {
    render(<EntityTasksPanel tasks={[]} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    expect(screen.getByText('Nenhuma tarefa aberta.')).toBeInTheDocument()
  })

  it('clicar em "+ Tarefa" chama onCreateTask', async () => {
    const onCreateTask = vi.fn()
    render(<EntityTasksPanel tasks={[]} onCreateTask={onCreateTask} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Tarefa' }))
    expect(onCreateTask).toHaveBeenCalled()
  })

  it('clicar em "+ Atividade" chama onCreateActivity', async () => {
    const onCreateActivity = vi.fn()
    render(<EntityTasksPanel tasks={[]} onCreateTask={vi.fn()} onCreateActivity={onCreateActivity} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Atividade' }))
    expect(onCreateActivity).toHaveBeenCalled()
  })

  it('clicar no título da tarefa chama onTaskClick com o id', async () => {
    const onTaskClick = vi.fn()
    render(<EntityTasksPanel tasks={tasks} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={onTaskClick} onCompleteTask={vi.fn()} />)
    await userEvent.click(screen.getByText(/ligar para o cliente/i))
    expect(onTaskClick).toHaveBeenCalledWith('t1')
  })

  it('clicar em "Concluir" chama onCompleteTask com o id', async () => {
    const onCompleteTask = vi.fn()
    render(<EntityTasksPanel tasks={tasks} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={onCompleteTask} />)
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    expect(onCompleteTask).toHaveBeenCalledWith('t1')
  })
})
```

- [ ] **Step 2: Confirmar que falha e criar `<EntityTasksPanel>`**

Run: `npm run test -- tests/unit/entity-tasks-panel.test.tsx`
Expected: FAIL (arquivo não existe)

```tsx
// src/components/tasks/entity-tasks-panel.tsx
'use client'

export type EntityOpenTask = {
  id: string
  title: string
  type: 'call' | 'whatsapp' | 'email' | 'meeting' | 'follow_up' | 'general' | 'other'
  due_date: string | null
  due_time: string | null
}

const TYPE_LABELS: Record<EntityOpenTask['type'], string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião',
  follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}

export function EntityTasksPanel({
  tasks, onCreateTask, onCreateActivity, onTaskClick, onCompleteTask,
}: {
  tasks: EntityOpenTask[]
  onCreateTask: () => void
  onCreateActivity: () => void
  onTaskClick: (taskId: string) => void
  onCompleteTask: (taskId: string) => void
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onCreateTask} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">
          + Tarefa
        </button>
        <button type="button" onClick={onCreateActivity} className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">
          + Atividade
        </button>
      </div>
      {tasks.length === 0 ? (
        <p className="text-xs text-gray-400">Nenhuma tarefa aberta.</p>
      ) : (
        <ul className="space-y-1">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center justify-between gap-2 rounded-md border border-gray-100 p-2 text-xs">
              <button type="button" onClick={() => onTaskClick(task.id)} className="text-left text-gray-800 hover:underline">
                {task.title}
                <span className="ml-1 text-gray-400">
                  {TYPE_LABELS[task.type]}
                  {task.due_date && ` · ${task.due_date}${task.due_time ? ` ${task.due_time.slice(0, 5)}` : ''}`}
                </span>
              </button>
              <button type="button" onClick={() => onCompleteTask(task.id)} className="shrink-0 rounded-md border border-gray-200 px-1.5 py-0.5 text-gray-700 hover:bg-gray-50">
                Concluir
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
```

- [ ] **Step 3: Rodar o teste**

Run: `npm run test -- tests/unit/entity-tasks-panel.test.tsx`
Expected: PASS

- [ ] **Step 4: Escrever o teste de `<ActivityFormDialog>` (falha primeiro)**

```tsx
// tests/unit/activity-form-dialog.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ActivityFormDialog } from '@/components/tasks/activity-form-dialog'

describe('ActivityFormDialog', () => {
  it('submete tipo, resultado e observações preenchidos', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true })
    render(<ActivityFormDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} />)
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'meeting')
    await userEvent.type(screen.getByLabelText('Resultado'), 'Reunião produtiva')
    await userEvent.type(screen.getByLabelText('Observações'), 'Enviar proposta amanhã')
    await userEvent.click(screen.getByRole('button', { name: /registrar/i }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ type: 'meeting', result: 'Reunião produtiva', observations: 'Enviar proposta amanhã' }))
  })

  it('mostra erro devolvido por onSubmit sem fechar o diálogo', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: 'Falha ao registrar' })
    const onOpenChange = vi.fn()
    render(<ActivityFormDialog open onOpenChange={onOpenChange} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: /registrar/i }))
    expect(await screen.findByText('Falha ao registrar')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 5: Confirmar que falha e criar `<ActivityFormDialog>`**

Run: `npm run test -- tests/unit/activity-form-dialog.test.tsx`
Expected: FAIL (arquivo não existe)

```tsx
// src/components/tasks/activity-form-dialog.tsx
'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export type ActivityType = 'call' | 'meeting' | 'message' | 'email' | 'note' | 'follow_up' | 'custom'

const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  call: 'Ligação', meeting: 'Reunião', message: 'Mensagem', email: 'E-mail', note: 'Nota', follow_up: 'Follow-up', custom: 'Personalizada',
}

export function ActivityFormDialog({
  open, onOpenChange, onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: { type: ActivityType; result: string; observations: string }) => Promise<{ ok: true } | { ok: false; message: string }>
}) {
  const [type, setType] = useState<ActivityType>('call')
  const [result, setResult] = useState('')
  const [observations, setObservations] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    const outcome = await onSubmit({ type, result, observations })
    setSubmitting(false)
    if (!outcome.ok) { setError(outcome.message); return }
    setError('')
    setType('call'); setResult(''); setObservations('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Registrar atividade</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="activity-type" className="block text-xs text-gray-500">Tipo</label>
            <select id="activity-type" value={type} onChange={(e) => setType(e.target.value as ActivityType)} className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm">
              {Object.entries(ACTIVITY_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="activity-result" className="block text-xs text-gray-500">Resultado</label>
            <input id="activity-result" value={result} onChange={(e) => setResult(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
          </div>
          <div>
            <label htmlFor="activity-observations" className="block text-xs text-gray-500">Observações</label>
            <textarea id="activity-observations" value={observations} onChange={(e) => setObservations(e.target.value)} rows={2} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
          </div>
          {error && <p className="text-xs text-danger-600">{error}</p>}
          <DialogFooter>
            <button type="submit" disabled={submitting} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {submitting ? 'Salvando...' : 'Registrar'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 6: Rodar o teste**

Run: `npm run test -- tests/unit/activity-form-dialog.test.tsx`
Expected: PASS

- [ ] **Step 7: Escrever os novos testes de `LeadDetailClient`/`ContactDetailClient` (falham primeiro)**

```tsx
// tests/unit/lead-detail-client.test.tsx — adicionar aos mocks existentes (mesmo padrão de
// vi.fn() içado usado por updateContact/createNote no topo do arquivo, para poder fazer
// asserções sobre a chamada sem precisar de import dinâmico):
const createTask = vi.fn()
const updateTask = vi.fn()
const completeTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
  completeTask: (...args: unknown[]) => completeTask(...args),
}))
const createActivity = vi.fn()
vi.mock('@/server/activities.actions', () => ({
  createActivity: (...args: unknown[]) => createActivity(...args),
}))

// Adicionar a baseProps: openTasks: [], owners: [{ id: 'user-1', name: 'Ana' }]

// Novos testes dentro de describe('LeadDetailClient', ...):
  it('clicar em "Ligar" abre o formulário de tarefa com tipo Ligação pré-selecionado', async () => {
    render(<LeadDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^ligar$/i }))
    expect(screen.getByLabelText('Tipo')).toHaveValue('call')
  })

  it('criar uma tarefa pelo botão "Agendar" chama createTask vinculada ao lead', async () => {
    createTask.mockResolvedValue({ ok: true, data: {} })
    render(<LeadDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^agendar$/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Reunião de apresentação')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Reunião de apresentação', type: 'meeting', lead_id: 'lead-1',
    })))
  })

  it('registrar uma atividade chama createActivity vinculada ao lead', async () => {
    createActivity.mockResolvedValue({ ok: true, data: {} })
    render(<LeadDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Atividade' }))
    await userEvent.type(screen.getByLabelText('Resultado'), 'Sem resposta')
    await userEvent.click(screen.getByRole('button', { name: /registrar/i }))
    await waitFor(() => expect(createActivity).toHaveBeenCalledWith('org-1', expect.objectContaining({
      result: 'Sem resposta', lead_id: 'lead-1',
    })))
  })
```

Aplicar o mesmo padrão de teste em `tests/unit/contact-detail-client.test.tsx`, trocando `lead_id: 'lead-1'` por `contact_id: 'contact-1'` e `LeadDetailClient`/`baseProps` pelos equivalentes de `ContactDetailClient` (a `baseProps` desse arquivo já usa `contact-1` como id, ver Task 18 Step 9).

- [ ] **Step 8: Confirmar que os novos testes falham**

Run: `npm run test -- tests/unit/lead-detail-client.test.tsx tests/unit/contact-detail-client.test.tsx`
Expected: FAIL (botões "Ligar"/"Agendar" ainda desabilitados, sem `<EntityTasksPanel>`/diálogos)

- [ ] **Step 9: Atualizar `lead-detail-client.tsx`**

```tsx
// src/app/(app)/leads/[id]/lead-detail-client.tsx
// Adicionar aos imports existentes:
import { EntityTasksPanel, type EntityOpenTask } from '@/components/tasks/entity-tasks-panel'
import { ActivityFormDialog } from '@/components/tasks/activity-form-dialog'
import { TaskFormDialog, type TaskFormValues, type TaskType } from '@/components/tasks/task-form-dialog'
import { TaskCompleteDialog } from '@/components/tasks/task-complete-dialog'
import { createTask, updateTask, completeTask } from '@/server/tasks.actions'
import { createActivity } from '@/server/activities.actions'

// Ampliar a assinatura de props (mantendo tudo que já existe) com:
//   openTasks: (EntityOpenTask & { priority: 'low' | 'medium' | 'high'; owner_id: string | null })[]
//   owners: { id: string; name: string }[]

// Dentro do componente, junto aos outros useState existentes:
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<typeof openTasks[number] | null>(null)
  const [prefilledType, setPrefilledType] = useState<TaskType>('general')
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null)
  const [activityDialogOpen, setActivityDialogOpen] = useState(false)

// Novas funções, junto às outras funções do componente:
  function openTaskDialog(type: TaskType = 'general') {
    setEditingTask(null)
    setPrefilledType(type)
    setTaskDialogOpen(true)
  }

  function handleTaskClick(taskId: string) {
    const task = openTasks.find((t) => t.id === taskId)
    if (!task) return
    setEditingTask(task)
    setTaskDialogOpen(true)
  }

  async function handleTaskSubmit(values: TaskFormValues) {
    const result = editingTask
      ? await updateTask(editingTask.id, {
          title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
          description: values.description || undefined,
        })
      : await createTask(organizationId, {
          title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
          description: values.description || undefined, due_date: values.dueDate || undefined, due_time: values.dueTime || undefined,
          lead_id: lead.id,
        })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleCompleteTask(result: string, observations: string) {
    if (!completingTaskId) return { ok: false as const, message: 'Nenhuma tarefa selecionada.' }
    const outcome = await completeTask(completingTaskId, result, observations)
    if (!outcome.ok) return { ok: false as const, message: outcome.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleActivitySubmit(values: { type: Parameters<typeof createActivity>[1]['type']; result: string; observations: string }) {
    const result = await createActivity(organizationId, { ...values, lead_id: lead.id })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

// Substituir os dois botões "Ligar"/"Agendar" desabilitados por:
            <button type="button" onClick={() => openTaskDialog('call')} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">Ligar</button>
            <button type="button" onClick={() => openTaskDialog('meeting')} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">Agendar</button>

// Adicionar uma nova <section> logo antes da seção "Histórico" (mesmo local onde a Fase 2
// adicionaria "Negócios" — aqui não existe essa seção em Lead, então esta é a primeira nova seção):
        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Tarefas e atividades</h2>
          <EntityTasksPanel
            tasks={openTasks}
            onCreateTask={() => openTaskDialog('general')}
            onCreateActivity={() => setActivityDialogOpen(true)}
            onTaskClick={handleTaskClick}
            onCompleteTask={setCompletingTaskId}
          />
        </section>

// Adicionar os três diálogos no fim do JSX, antes do </div> que fecha o componente (junto ao
// <Dialog> de conversão já existente):
      <TaskFormDialog
        open={taskDialogOpen}
        onOpenChange={setTaskDialogOpen}
        owners={owners}
        title={editingTask ? 'Editar tarefa' : 'Nova tarefa'}
        initialValues={editingTask
          ? { title: editingTask.title, type: editingTask.type, priority: editingTask.priority, ownerId: editingTask.owner_id }
          : { type: prefilledType }}
        onSubmit={handleTaskSubmit}
      />
      <TaskCompleteDialog
        open={completingTaskId !== null}
        onOpenChange={(open) => !open && setCompletingTaskId(null)}
        onComplete={handleCompleteTask}
        onCreateNext={() => openTaskDialog('follow_up')}
      />
      <ActivityFormDialog open={activityDialogOpen} onOpenChange={setActivityDialogOpen} onSubmit={handleActivitySubmit} />
```

- [ ] **Step 10: Atualizar `src/app/(app)/leads/[id]/page.tsx`**

```tsx
// Adicionar depois da query de customFieldValues existente:
  const { data: openTasksRaw } = await supabase
    .from('tasks').select('id, title, type, priority, owner_id, due_date, due_time')
    .eq('lead_id', id).eq('status', 'pending').order('due_date', { ascending: true, nullsFirst: false })
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

// E adicionar duas props ao <LeadDetailClient>:
      openTasks={openTasksRaw ?? []}
      owners={owners}
```

- [ ] **Step 11: Repetir os Steps 9-10 para `ContactDetailClient`**

Mesmas mudanças em `src/app/(app)/contacts/[id]/contact-detail-client.tsx` (trocando `lead_id: lead.id`
por `contact_id: contact.id` em `handleTaskSubmit`/`handleActivitySubmit`, e os botões "Ligar"/
"Agendar" ficam no mesmo lugar do JSX de `ContactDetailClient`) e em
`src/app/(app)/contacts/[id]/page.tsx` (a query de `openTasksRaw` filtra por `.eq('contact_id', id)`
em vez de `.eq('lead_id', id)`).

- [ ] **Step 12: Rodar todos os testes afetados**

Run: `npm run test -- tests/unit/lead-detail-client.test.tsx tests/unit/contact-detail-client.test.tsx tests/unit/entity-tasks-panel.test.tsx tests/unit/activity-form-dialog.test.tsx`
Expected: PASS

- [ ] **Step 13: Commit**

```bash
git add src/components/tasks/entity-tasks-panel.tsx tests/unit/entity-tasks-panel.test.tsx src/components/tasks/activity-form-dialog.tsx tests/unit/activity-form-dialog.test.tsx src/app/\(app\)/leads/\[id\]/page.tsx src/app/\(app\)/leads/\[id\]/lead-detail-client.tsx tests/unit/lead-detail-client.test.tsx src/app/\(app\)/contacts/\[id\]/page.tsx src/app/\(app\)/contacts/\[id\]/contact-detail-client.tsx tests/unit/contact-detail-client.test.tsx
git commit -m "feat: tarefas e atividades nas paginas de Lead e Contato, ativa botoes Ligar/Agendar"
```

---

## Task 19: Entrada de Tarefas/Atividades em Empresa e Negócio

**Files:**
- Modify: `src/app/(app)/companies/[id]/page.tsx`
- Modify: `src/app/(app)/companies/[id]/company-detail-client.tsx`
- Modify: `tests/unit/company-detail-client.test.tsx`
- Modify: `src/app/(app)/deals/[id]/page.tsx`
- Modify: `src/app/(app)/deals/[id]/deal-detail-client.tsx`
- Modify: `tests/unit/deal-detail-client.test.tsx`

**Interfaces:**
- Consumes: `<EntityTasksPanel>`/`<ActivityFormDialog>` (Task 18, sem nenhuma mudança), `<TaskFormDialog>`
  (Task 12), `<TaskCompleteDialog>` (Task 13), `createTask`/`updateTask`/`completeTask` (Task 9),
  `createActivity` (Task 10).

Empresa e Negócio não têm os botões "Ligar"/"Agendar" que Lead/Contato tinham (só "Editar") — aqui a
única entrada nova é a seção "Tarefas e atividades" com os botões "+ Tarefa"/"+ Atividade" do próprio
`<EntityTasksPanel>`. Mesmo padrão de wiring da Task 18, sem componente novo.

- [ ] **Step 1: Escrever os novos testes de `CompanyDetailClient`/`DealDetailClient` (falham primeiro)**

```tsx
// tests/unit/company-detail-client.test.tsx — adicionar aos mocks existentes (mesmo padrão de
// vi.fn() içado já usado por updateCompany/createNote no topo do arquivo):
const createTask = vi.fn()
const updateTask = vi.fn()
const completeTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
  completeTask: (...args: unknown[]) => completeTask(...args),
}))
const createActivity = vi.fn()
vi.mock('@/server/activities.actions', () => ({
  createActivity: (...args: unknown[]) => createActivity(...args),
}))

// Adicionar a baseProps: openTasks: [], owners: [{ id: 'user-1', name: 'Ana' }]

// Novo teste dentro de describe('CompanyDetailClient', ...):
  it('criar uma tarefa pelo painel chama createTask vinculada à empresa', async () => {
    createTask.mockResolvedValue({ ok: true, data: {} })
    render(<CompanyDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Tarefa' }))
    await userEvent.type(screen.getByLabelText('Título'), 'Follow-up comercial')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Follow-up comercial', company_id: 'co1',
    })))
  })
```

Aplicar o mesmo padrão em `tests/unit/deal-detail-client.test.tsx`, trocando `company_id: 'co1'` por
`deal_id: 'deal-1'` e `CompanyDetailClient` pelo equivalente de `DealDetailClient`.

- [ ] **Step 2: Confirmar que falham**

Run: `npm run test -- tests/unit/company-detail-client.test.tsx tests/unit/deal-detail-client.test.tsx`
Expected: FAIL (sem `<EntityTasksPanel>` ainda)

- [ ] **Step 3: Atualizar `company-detail-client.tsx`**

```tsx
// src/app/(app)/companies/[id]/company-detail-client.tsx
// Adicionar aos imports existentes:
import { EntityTasksPanel, type EntityOpenTask } from '@/components/tasks/entity-tasks-panel'
import { ActivityFormDialog } from '@/components/tasks/activity-form-dialog'
import { TaskFormDialog, type TaskFormValues, type TaskType } from '@/components/tasks/task-form-dialog'
import { TaskCompleteDialog } from '@/components/tasks/task-complete-dialog'
import { createTask, updateTask, completeTask } from '@/server/tasks.actions'
import { createActivity } from '@/server/activities.actions'

// Ampliar a assinatura de props com:
//   openTasks: (EntityOpenTask & { priority: 'low' | 'medium' | 'high'; owner_id: string | null })[]
//   owners: { id: string; name: string }[]

// Dentro do componente, junto aos outros useState existentes:
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<typeof openTasks[number] | null>(null)
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null)
  const [activityDialogOpen, setActivityDialogOpen] = useState(false)

// Novas funções:
  function openTaskDialog() {
    setEditingTask(null)
    setTaskDialogOpen(true)
  }

  function handleTaskClick(taskId: string) {
    const task = openTasks.find((t) => t.id === taskId)
    if (!task) return
    setEditingTask(task)
    setTaskDialogOpen(true)
  }

  async function handleTaskSubmit(values: TaskFormValues) {
    const result = editingTask
      ? await updateTask(editingTask.id, {
          title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
          description: values.description || undefined,
        })
      : await createTask(organizationId, {
          title: values.title, type: values.type, priority: values.priority, owner_id: values.ownerId,
          description: values.description || undefined, due_date: values.dueDate || undefined, due_time: values.dueTime || undefined,
          company_id: company.id,
        })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleCompleteTask(result: string, observations: string) {
    if (!completingTaskId) return { ok: false as const, message: 'Nenhuma tarefa selecionada.' }
    const outcome = await completeTask(completingTaskId, result, observations)
    if (!outcome.ok) return { ok: false as const, message: outcome.message }
    router.refresh()
    return { ok: true as const }
  }

  async function handleActivitySubmit(values: { type: Parameters<typeof createActivity>[1]['type']; result: string; observations: string }) {
    const result = await createActivity(organizationId, { ...values, company_id: company.id })
    if (!result.ok) return { ok: false as const, message: result.message }
    router.refresh()
    return { ok: true as const }
  }

// Adicionar uma nova <section> logo antes da seção "Histórico":
        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Tarefas e atividades</h2>
          <EntityTasksPanel
            tasks={openTasks}
            onCreateTask={openTaskDialog}
            onCreateActivity={() => setActivityDialogOpen(true)}
            onTaskClick={handleTaskClick}
            onCompleteTask={setCompletingTaskId}
          />
        </section>

// Adicionar os três diálogos no fim do JSX, antes do fechamento do componente:
      <TaskFormDialog
        open={taskDialogOpen}
        onOpenChange={setTaskDialogOpen}
        owners={owners}
        title={editingTask ? 'Editar tarefa' : 'Nova tarefa'}
        initialValues={editingTask
          ? { title: editingTask.title, type: editingTask.type, priority: editingTask.priority, ownerId: editingTask.owner_id }
          : undefined}
        onSubmit={handleTaskSubmit}
      />
      <TaskCompleteDialog
        open={completingTaskId !== null}
        onOpenChange={(open) => !open && setCompletingTaskId(null)}
        onComplete={handleCompleteTask}
        onCreateNext={openTaskDialog}
      />
      <ActivityFormDialog open={activityDialogOpen} onOpenChange={setActivityDialogOpen} onSubmit={handleActivitySubmit} />
```

- [ ] **Step 4: Atualizar `src/app/(app)/companies/[id]/page.tsx`**

```tsx
// Adicionar depois da query de customFieldValues existente:
  const { data: openTasksRaw } = await supabase
    .from('tasks').select('id, title, type, priority, owner_id, due_date, due_time')
    .eq('company_id', id).eq('status', 'pending').order('due_date', { ascending: true, nullsFirst: false })
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

// E adicionar duas props ao <CompanyDetailClient>:
      openTasks={openTasksRaw ?? []}
      owners={owners}
```

- [ ] **Step 5: Repetir os Steps 3-4 para `DealDetailClient`**

Mesmas mudanças em `src/app/(app)/deals/[id]/deal-detail-client.tsx` (trocando `company_id:
company.id` por `deal_id: deal.id` em `handleTaskSubmit`/`handleActivitySubmit`) e em
`src/app/(app)/deals/[id]/page.tsx` (a query de `openTasksRaw` filtra por `.eq('deal_id', id)` em vez
de `.eq('company_id', id)`).

- [ ] **Step 6: Rodar todos os testes afetados**

Run: `npm run test -- tests/unit/company-detail-client.test.tsx tests/unit/deal-detail-client.test.tsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/app/\(app\)/companies/\[id\]/page.tsx src/app/\(app\)/companies/\[id\]/company-detail-client.tsx tests/unit/company-detail-client.test.tsx src/app/\(app\)/deals/\[id\]/page.tsx src/app/\(app\)/deals/\[id\]/deal-detail-client.tsx tests/unit/deal-detail-client.test.tsx
git commit -m "feat: tarefas e atividades nas paginas de Empresa e Negocio"
```

---

## Task 20: Smoke Test E2E — tarefa de ponta a ponta

**Files:**
- Create: `tests/e2e/tasks-agenda.spec.ts`

**Interfaces:**
- Consumes: toda a fase (páginas `/tasks`, `/calendar`, detalhe de Contato).

Cobre o loop completo: criar tarefa a partir do Contato → aparece na Central de Tarefas → aparece na
Agenda (por ter horário) → concluir com resultado → some da Agenda → atividade e evento de conclusão
aparecem na timeline do Contato. Mesmo tipo de bug de fronteira `'use client'`/Server Component que
passou batido na Fase 2 só foi pego pelo smoke E2E real, não pelos testes unitários mockados — por
isso pelo menos um E2E de ponta a ponta é obrigatório ao final da fase.

- [ ] **Step 1: Escrever o teste**

```ts
// tests/e2e/tasks-agenda.spec.ts
import { test, expect } from '@playwright/test'

function todayLocalISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test('cria tarefa a partir do contato, vê na central de tarefas e na agenda, conclui e vê na timeline', async ({ page }) => {
  const uniqueEmail = `e2e-tasks-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E Tarefas')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E Tarefas')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Contatos' }).click()
  await expect(page).toHaveURL('/contacts')
  await page.getByRole('button', { name: 'Novo contato' }).click()
  await page.getByLabel('Nome').fill('Contato E2E Tarefas')
  await page.getByRole('button', { name: 'Criar contato' }).click()

  const contactLink = page.getByRole('link', { name: 'Contato E2E Tarefas' })
  await expect(contactLink).toBeVisible()
  await contactLink.click()
  await expect(page.getByRole('heading', { name: 'Contato E2E Tarefas' })).toBeVisible()

  // Criar a tarefa a partir do painel "Tarefas e atividades" do Contato (Task 18), com data de
  // hoje calculada localmente (nunca via toISOString) para cair no bucket "Hoje" e aparecer na
  // visão de mês da Agenda sem precisar navegar entre meses.
  const dueDate = todayLocalISO()
  await page.getByRole('button', { name: '+ Tarefa' }).click()
  await page.getByLabel('Título').fill('Ligar para negociar')
  await page.getByLabel('Data').fill(dueDate)
  await page.getByLabel('Horário').fill('14:00')
  await page.getByRole('button', { name: /salvar tarefa/i }).click()

  // Painel do próprio Contato já reflete a tarefa criada (router.refresh() recarrega os dados do
  // Server Component).
  await expect(page.getByText('Ligar para negociar')).toBeVisible()

  await page.goto('/tasks')
  await expect(page.getByText('Ligar para negociar')).toBeVisible()

  await page.goto('/calendar')
  await expect(page.getByText(/Ligar para negociar/)).toBeVisible()

  // Clicar no evento abre a tarefa de origem para edição (mesmo diálogo, título pré-preenchido) —
  // fecha sem salvar para não interferir no restante do fluxo.
  await page.getByText(/Ligar para negociar/).click()
  await expect(page.getByRole('heading', { name: 'Editar tarefa' })).toBeVisible()
  await expect(page.getByLabel('Título')).toHaveValue('Ligar para negociar')
  await page.keyboard.press('Escape')

  await page.goto('/tasks')
  await page.getByRole('button', { name: 'Concluir' }).click()
  const completeDialog = page.getByRole('dialog', { name: 'Concluir tarefa' })
  await completeDialog.getByLabel('Resultado (opcional)').fill('Cliente confirmou reunião')
  await completeDialog.getByRole('button', { name: /^concluir$/i }).click()
  await expect(completeDialog.getByText('Tarefa concluída.')).toBeVisible()
  await completeDialog.getByRole('button', { name: 'Fechar' }).click()

  // Concluir remove o evento-espelho: a tarefa não aparece mais na Agenda.
  await page.goto('/calendar')
  await expect(page.getByText(/Ligar para negociar/)).not.toBeVisible()

  // Timeline do Contato mostra a conclusão e a atividade gerada com o resultado informado.
  await page.goto('/contacts')
  await page.getByRole('link', { name: 'Contato E2E Tarefas' }).click()
  await expect(page.getByText('Tarefa concluída: "Ligar para negociar"')).toBeVisible()
  await expect(page.getByText('Atividade registrada: Cliente confirmou reunião')).toBeVisible()
})
```

- [ ] **Step 2: Rodar o teste E2E**

Run: `npm run test:e2e -- tests/e2e/tasks-agenda.spec.ts`
Expected: PASS

- [ ] **Step 3: Rodar a suíte completa (unitários + integração + E2E) uma última vez**

Run: `npm run test && npm run test:e2e`
Expected: PASS (a suíte de integração acumula dados no projeto Supabase na nuvem entre rodadas —
comportamento esperado e documentado no README, não um problema a corrigir).

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/tasks-agenda.spec.ts
git commit -m "test: smoke e2e de tarefas de ponta a ponta (contato -> central -> agenda -> conclusao -> timeline)"
```

---

## Critérios de conclusão da fase

- Usuário cria uma tarefa vinculada a um Lead/Contato/Empresa/Negócio (em qualquer combinação,
  inclusive nenhuma) e ela aparece no bucket correto da Central de Tarefas.
- Tarefa com `due_date`+`due_time` aparece automaticamente na Agenda; perder o horário ou ser
  concluída/excluída a remove de lá.
- Concluir uma tarefa marca o status, opcionalmente registra uma Atividade com resultado/observações,
  e oferece criar a próxima tarefa de follow-up pré-preenchida.
- Reagendar uma tarefa atualiza data/hora e reflete imediatamente na Agenda.
- Timeline de Lead/Contato/Empresa/Negócio mostra criação/conclusão de tarefas e atividades
  registradas, intercaladas com notas e mudanças de campo já existentes.
- Dois usuários de organizações diferentes nunca veem Tarefas/Atividades/Eventos um do outro
  (comprovado por teste automatizado), e as RPCs rejeitam FKs de entidades de outra organização.
- Botões "Ligar"/"Agendar" em Lead e Contato, antes desabilitados com "Em breve", agora abrem a
  criação de tarefa com o tipo correspondente pré-selecionado.
- Suíte completa (unitários + integração + E2E), build e `tsc --noEmit` limpos.
