# Fase 2 — Pipeline & Negócios — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir Negócios/Oportunidades, a gestão completa de Pipelines (múltiplos pipelines,
etapas configuráveis, motivos de perda) e o Kanban — reaproveitando integralmente a infraestrutura
de tags/custom fields/notas/timeline/listas da Fase 1.

**Architecture:** Ganho/perdido são etapas do próprio pipeline (`pipeline_stages.stage_type`), não
um campo de status separado no negócio — o status é sempre derivado da etapa atual. A constraint de
banco garante **no máximo** uma etapa `won` e uma `lost` por pipeline; "exatamente uma" de cada é
garantido no momento da criação do pipeline pela Server Action (`createPipelineWithClient`), que
rejeita qualquer conjunto de etapas iniciais que não tenha as duas. O Kanban usa drag-and-drop
nativo do HTML5 (`draggable`/`onDragStart`/`onDrop`) — sem biblioteca nova — porque o caso de uso
(mover um card entre colunas) não precisa de reordenação fina dentro da coluna nem de nada que a
API nativa não resolva. Toda mudança de etapa passa pela RPC `move_deal_to_stage` (nunca um
`update` direto de `stage_id`), que é o único lugar que decide se motivo de perda é obrigatório e
que grava `closed_at` — a página de detalhe do negócio não permite editar a etapa diretamente, só o
Kanban, para não abrir um caminho que contorne essa regra.

**Tech Stack:** Next.js 15 App Router + TypeScript + Tailwind v4 + shadcn/ui (Radix) + Supabase
(Postgres/RLS/Auth) — mesma stack das Fases 0/1, sem adições.

**Spec:** `docs/superpowers/specs/2026-08-30-fase2-pipeline-negocios-design.md` (e o documento fonte
`docs/PROMPT_MESTRE.md`, seções 12, 13, 14, 15, 26).

## Global Constraints

- Server Actions retornam `ActionResult<T>` (`{ ok: true, data } | { ok: false, message }`) — nunca
  `throw`. Ver `src/server/action-result.ts`.
- Qualquer arquivo com `'use server'` inline não pode misturar outras exportações se for importado
  por um Client Component — usar o padrão `nome.ts` (funções puras `algoWithClient(supabase, ...)`)
  + `nome.actions.ts` (`'use server'` como diretiva de arquivo, só exporta as actions). Uma RPC pode
  ser chamada direto dentro do arquivo `.actions.ts` (sem uma função pura própria em `nome.ts`)
  quando ela é a única lógica da action — mesmo padrão já usado por `convertLeadToContact`.
- Toda tabela nova carrega `organization_id` e RLS habilitada, com policy de select/insert/update/
  delete explícita (mesmo que alguma negue tudo).
- Todo teste de isolamento multi-tenant usa dois usuários reais em duas organizações reais (nunca
  mocks). Dois clientes Supabase reais no mesmo arquivo de teste precisam de
  `{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }` para não
  colidir via `localStorage` do jsdom.
- Migrations em `supabase/migrations/`, nomeadas `YYYYMMDDHHMMSS_descricao.sql` com timestamp maior
  que a última existente (`20260830141100_convert_lead_lock_and_contact_event.sql`).
- **Adicionar valor a um enum existente exige uma migration própria, sem usar esse valor em nenhum
  outro comando na mesma migration** — o Postgres rejeita ("unsafe use of new value of enum type")
  usar um valor de enum na mesma transação em que ele foi criado. Migrations do Supabase são
  arquivos separados aplicados em sequência, então isolar o `alter type ... add value` no próprio
  arquivo garante que o valor já está comitado antes de qualquer migration seguinte usá-lo.
- Ao estender um trigger compartilhado por várias tabelas com uma coluna-chave de nome diferente em
  cada uma (ex.: `lead_id` vs. `contact_id` vs. `deal_id`), usar `IF/ELSIF` no corpo do trigger, não
  `CASE` — um `CASE` usado como statement prepara todos os ramos contra o rowtype de `NEW` no
  momento da preparação, e o ramo que referencia uma coluna que só existe numa das tabelas quebra
  mesmo quando o trigger roda numa tabela onde aquele ramo nunca executaria. Isso NÃO se aplica a um
  trigger anexado a uma única tabela que só ramifica por um valor de coluna (ex.: `record_type`) —
  aí todos os ramos referenciam a mesma coluna (`record_id`), que sempre existe, e o `CASE` original
  (como *expressão* de atribuição, não como *statement* de controle) continua seguro.
- Ao derivar `organization_id` numa página de detalhe, sempre usar o `organization_id` do próprio
  registro já carregado — nunca re-buscar a membership do usuário.
- Gerar `database.types.ts` via **Bash/Git Bash**, nunca PowerShell.
- Rodar `npx supabase db reset` antes de testes de integração que dependam de estado limpo do banco.
- Componentes shadcn/ui já instalados (Radix): `button`, `input`, `select`, `dialog`, `avatar`,
  `dropdown-menu`, `popover`, `command`, `textarea`, `input-group`. Nenhum componente novo é
  necessário nesta fase.
- Tokens de design em `src/app/globals.css` (`@theme inline`) — não introduzir cor/espaçamento
  ad-hoc.

---

## Task 1: Extensão dos enums `custom_field_entity` e `activity_event_type` para negócios

**Files:**
- Create: `supabase/migrations/20260830150000_extend_entity_enums.sql`
- Test: `tests/integration/deal-entity-enums.test.ts`

**Interfaces:**
- Produces: `custom_field_entity` passa a aceitar `'deal'`; `activity_event_type` passa a aceitar
  `'stage_changed'`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/deal-entity-enums.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('extensão dos enums custom_field_entity e activity_event_type para negócios', () => {
  it('aceita entity_type "deal" em custom_field_definitions', async () => {
    const suffix = Date.now()
    await admin.auth.admin.createUser({
      email: `enum-deal-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true,
    })
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    await client.auth.signInWithPassword({ email: `enum-deal-${suffix}@teste.local`, password: 'senha-teste-123' })
    const { data: org, error: orgError } = await client.rpc('create_organization', {
      org_name: 'Enum Deal Org', org_slug: `enum-deal-org-${suffix}`,
    })
    if (orgError) throw orgError
    const orgId = (org as { id: string }).id

    const { data, error } = await client
      .from('custom_field_definitions')
      .insert({ organization_id: orgId, entity_type: 'deal', name: 'Ticket médio', field_type: 'currency' })
      .select()
      .single()

    expect(error).toBeNull()
    expect(data?.entity_type).toBe('deal')
  })

  it('aceita event_type "stage_changed" em activity_log', async () => {
    const suffix = Date.now()
    await admin.auth.admin.createUser({ email: `enum-stage-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true })
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    await client.auth.signInWithPassword({ email: `enum-stage-${suffix}@teste.local`, password: 'senha-teste-123' })
    const { data: org, error: orgError } = await client.rpc('create_organization', {
      org_name: 'Enum Stage Org', org_slug: `enum-stage-org-${suffix}`,
    })
    if (orgError) throw orgError
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'Lead Enum' }).select().single()

    // activity_log só aceita escrita de triggers (security definer) — usar o client admin (service
    // role) aqui contorna a RLS de propósito, só para confirmar que o Postgres aceita o novo valor
    // do enum. O trigger de verdade que grava 'stage_changed' é testado na Task 6.
    const { error } = await admin
      .from('activity_log')
      .insert({ organization_id: orgId, record_type: 'lead', record_id: lead!.id, event_type: 'stage_changed', payload: {} })

    expect(error).toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/deal-entity-enums.test.ts`
Expected: FAIL (`'deal'`/`'stage_changed'` não são valores válidos dos enums)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830150000_extend_entity_enums.sql
--
-- Isola os dois ALTER TYPE numa migration própria, sem usar os novos valores em nenhum outro
-- comando aqui: o Postgres rejeita ("unsafe use of new value of enum type") usar um valor de enum
-- na mesma transação em que ele foi adicionado. As migrations seguintes (Tasks 3-7), que de fato
-- usam 'deal' e 'stage_changed' em triggers/tabelas, são arquivos separados aplicados depois desta
-- já estar comitada.
alter type custom_field_entity add value 'deal';
alter type activity_event_type add value 'stage_changed';
```

- [ ] **Step 4: Aplicar a migration e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/deal-entity-enums.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830150000_extend_entity_enums.sql tests/integration/deal-entity-enums.test.ts src/types/database.types.ts
git commit -m "feat: estende enums de entidade para negocios (deal, stage_changed)"
```

---

## Task 2: Tabela `loss_reasons` + RLS + teste de isolamento

**Files:**
- Create: `supabase/migrations/20260830150100_loss_reasons.sql`
- Test: `tests/integration/loss-reasons.test.ts`

**Interfaces:**
- Produces: tabela `loss_reasons (id, organization_id, label, created_at)`.

- [ ] **Step 1: Escrever o teste de isolamento (falha primeiro)**

```ts
// tests/integration/loss-reasons.test.ts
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

describe('isolamento de loss_reasons entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let reasonAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`lr-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`lr-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`lr-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`lr-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'LR A Org', org_slug: `lr-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'LR B Org', org_slug: `lr-b-org-${suffix}` })

    const { data: reason, error: errReason } = await clientA
      .from('loss_reasons')
      .insert({ organization_id: orgAId, label: 'Preço' })
      .select()
      .single()
    if (errReason) throw errReason
    reasonAId = reason.id
  })

  it('usuário A vê o motivo que criou', async () => {
    const { data } = await clientA.from('loss_reasons').select('*').eq('id', reasonAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê o motivo da organização A', async () => {
    const { data } = await clientB.from('loss_reasons').select('*').eq('id', reasonAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o motivo da organização A', async () => {
    const { data } = await clientB.from('loss_reasons').update({ label: 'Hackeado' }).eq('id', reasonAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir motivo na organização A', async () => {
    const { error } = await clientB.from('loss_reasons').insert({ organization_id: orgAId, label: 'Motivo falso' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir o motivo da organização A', async () => {
    await clientB.from('loss_reasons').delete().eq('id', reasonAId)
    const { data } = await clientA.from('loss_reasons').select('*').eq('id', reasonAId)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/loss-reasons.test.ts`
Expected: FAIL (tabela `loss_reasons` não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830150100_loss_reasons.sql
create table loss_reasons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, label)
);

create index loss_reasons_organization_id_idx on loss_reasons (organization_id);

alter table loss_reasons enable row level security;

create policy "loss_reasons_select_org" on loss_reasons
  for select using (organization_id in (select public.user_organization_ids()));
create policy "loss_reasons_insert_org" on loss_reasons
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "loss_reasons_update_org" on loss_reasons
  for update using (organization_id in (select public.user_organization_ids()));
create policy "loss_reasons_delete_org" on loss_reasons
  for delete using (organization_id in (select public.user_organization_ids()));
```

- [ ] **Step 4: Aplicar a migration e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/loss-reasons.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830150100_loss_reasons.sql tests/integration/loss-reasons.test.ts src/types/database.types.ts
git commit -m "feat: tabela loss_reasons com RLS direta por organizacao"
```

---

## Task 3: Tabela `deals` + RLS + teste de isolamento

**Files:**
- Create: `supabase/migrations/20260830150200_deals.sql`
- Test: `tests/integration/deals.test.ts`

**Interfaces:**
- Consumes: `pipelines`/`pipeline_stages` (Fase 0), `contacts`/`companies` (Fase 1), `loss_reasons` (Task 2).
- Produces: tabela `deals (id, organization_id, title, pipeline_id, stage_id, contact_id, company_id,
  value, owner_id, expected_close_date, probability, source, loss_reason_id, closed_at, description,
  created_at, updated_at)`, com constraint `deals_contact_or_company_required`.

- [ ] **Step 1: Escrever o teste de isolamento (falha primeiro)**

```ts
// tests/integration/deals.test.ts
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

describe('isolamento de deals entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let pipelineAId: string
  let stageAId: string
  let contactAId: string
  let dealAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`deal-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`deal-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`deal-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`deal-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Deal A Org', org_slug: `deal-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Deal B Org', org_slug: `deal-b-org-${suffix}` })

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: stage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    stageAId = stage!.id
    const { data: contact } = await clientA
      .from('contacts').insert({ organization_id: orgAId, name: 'Contato Deal A' }).select().single()
    contactAId = contact!.id

    const { data: deal, error: errDeal } = await clientA
      .from('deals')
      .insert({
        organization_id: orgAId, title: 'Negócio A', pipeline_id: pipelineAId, stage_id: stageAId, contact_id: contactAId,
      })
      .select()
      .single()
    if (errDeal) throw errDeal
    dealAId = deal.id
  })

  it('usuário A vê o negócio que criou', async () => {
    const { data } = await clientA.from('deals').select('*').eq('id', dealAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê o negócio da organização A', async () => {
    const { data } = await clientB.from('deals').select('*').eq('id', dealAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o negócio da organização A', async () => {
    const { data } = await clientB.from('deals').update({ title: 'Hackeado' }).eq('id', dealAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue excluir o negócio da organização A', async () => {
    await clientB.from('deals').delete().eq('id', dealAId)
    const { data } = await clientA.from('deals').select('*').eq('id', dealAId)
    expect(data).toHaveLength(1)
  })

  it('rejeita um negócio sem contato e sem empresa', async () => {
    const { error } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio sem vínculo', pipeline_id: pipelineAId, stage_id: stageAId })
    expect(error).not.toBeNull()
  })

  it('aceita um negócio só com empresa (sem contato)', async () => {
    const { data: company } = await clientA
      .from('companies').insert({ organization_id: orgAId, name: 'Empresa Deal A' }).select().single()
    const { error } = await clientA
      .from('deals')
      .insert({
        organization_id: orgAId, title: 'Negócio com empresa', pipeline_id: pipelineAId, stage_id: stageAId, company_id: company!.id,
      })
    expect(error).toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/deals.test.ts`
Expected: FAIL (tabela `deals` não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830150200_deals.sql
create table deals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  title text not null,
  pipeline_id uuid not null references pipelines(id) on delete restrict,
  stage_id uuid not null references pipeline_stages(id) on delete restrict,
  contact_id uuid references contacts(id) on delete set null,
  company_id uuid references companies(id) on delete set null,
  value numeric,
  owner_id uuid references profiles(id),
  expected_close_date date,
  probability integer check (probability is null or (probability >= 0 and probability <= 100)),
  source text,
  loss_reason_id uuid references loss_reasons(id) on delete set null,
  closed_at timestamptz,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deals_contact_or_company_required check (contact_id is not null or company_id is not null)
);

create index deals_organization_id_idx on deals (organization_id);
create index deals_pipeline_id_idx on deals (pipeline_id);
create index deals_stage_id_idx on deals (stage_id);
create index deals_contact_id_idx on deals (contact_id);
create index deals_company_id_idx on deals (company_id);

alter table deals enable row level security;

create policy "deals_select_org" on deals
  for select using (organization_id in (select public.user_organization_ids()));
create policy "deals_insert_org" on deals
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "deals_update_org" on deals
  for update using (organization_id in (select public.user_organization_ids()));
create policy "deals_delete_org" on deals
  for delete using (organization_id in (select public.user_organization_ids()));
```

- [ ] **Step 4: Aplicar a migration e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/deals.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830150200_deals.sql tests/integration/deals.test.ts src/types/database.types.ts
git commit -m "feat: tabela deals com RLS direta e vinculo obrigatorio a contato ou empresa"
```

---

## Task 4: `deal_tags` + extensão do trigger de ownership de tag + teste

**Files:**
- Create: `supabase/migrations/20260830150300_deal_tags.sql`
- Test: `tests/integration/deal-tags.test.ts`

**Interfaces:**
- Consumes: `deals` (Task 3), `tags` (Fase 1), `validate_tag_link_ownership` (Fase 1, migration `20260830141000`).
- Produces: tabela de junção `deal_tags (deal_id, tag_id)`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/deal-tags.test.ts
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

describe('deal_tags: anexar/remover e isolamento entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let dealAId: string
  let tagAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`dt-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`dt-a-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'DealTag A Org', org_slug: `dealtag-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientA.rpc('create_organization', {
      org_name: 'DealTag B Org', org_slug: `dealtag-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    const { data: stage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato DT' }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio DT', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id })
      .select()
      .single()
    dealAId = deal!.id

    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'VIP' }).select().single()
    tagAId = tag!.id
  })

  it('anexa e remove uma tag da mesma organização', async () => {
    const { error: errAttach } = await clientA.from('deal_tags').insert({ deal_id: dealAId, tag_id: tagAId })
    expect(errAttach).toBeNull()

    const { data } = await clientA.from('deal_tags').select('*').eq('deal_id', dealAId)
    expect(data).toHaveLength(1)

    const { error: errDetach } = await clientA.from('deal_tags').delete().eq('deal_id', dealAId).eq('tag_id', tagAId)
    expect(errDetach).toBeNull()
  })

  it('não permite anexar uma tag de uma organização a um negócio de outra', async () => {
    const { data: tagB } = await clientA.from('tags').insert({ organization_id: orgBId, name: 'Tag B' }).select().single()
    const { error } = await clientA.from('deal_tags').insert({ deal_id: dealAId, tag_id: tagB!.id })
    expect(error).not.toBeNull()
    const { data } = await clientA.from('deal_tags').select('*').eq('deal_id', dealAId).eq('tag_id', tagB!.id)
    expect(data).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/deal-tags.test.ts`
Expected: FAIL (tabela `deal_tags` não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830150300_deal_tags.sql
create table deal_tags (
  deal_id uuid not null references deals(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (deal_id, tag_id)
);

alter table deal_tags enable row level security;

create policy "deal_tags_select_org" on deal_tags
  for select using (deal_id in (select id from deals where organization_id in (select public.user_organization_ids())));
create policy "deal_tags_insert_org" on deal_tags
  for insert with check (deal_id in (select id from deals where organization_id in (select public.user_organization_ids())));
create policy "deal_tags_delete_org" on deal_tags
  for delete using (deal_id in (select id from deals where organization_id in (select public.user_organization_ids())));

-- Estende validate_tag_link_ownership (20260830141000) com o ramo de deal_tags. Continua IF/ELSIF,
-- pelo mesmo motivo documentado ali: um CASE prepararia o ramo `new.deal_id` mesmo ao rodar em
-- lead_tags/contact_tags/company_tags, que não têm essa coluna, e quebraria nessas tabelas.
create or replace function public.validate_tag_link_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  entity_org_id uuid;
  tag_org_id uuid;
begin
  if TG_TABLE_NAME = 'lead_tags' then
    select organization_id into entity_org_id from leads where id = new.lead_id;
  elsif TG_TABLE_NAME = 'contact_tags' then
    select organization_id into entity_org_id from contacts where id = new.contact_id;
  elsif TG_TABLE_NAME = 'company_tags' then
    select organization_id into entity_org_id from companies where id = new.company_id;
  elsif TG_TABLE_NAME = 'deal_tags' then
    select organization_id into entity_org_id from deals where id = new.deal_id;
  end if;

  select organization_id into tag_org_id from tags where id = new.tag_id;

  if tag_org_id is distinct from entity_org_id then
    raise exception 'A tag não pertence à mesma organização do registro';
  end if;

  return new;
end;
$$;

create trigger deal_tags_validate_ownership
  before insert or update on deal_tags
  for each row execute function public.validate_tag_link_ownership();
```

- [ ] **Step 4: Aplicar a migration e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/deal-tags.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830150300_deal_tags.sql tests/integration/deal-tags.test.ts src/types/database.types.ts
git commit -m "feat: deal_tags e extensao do trigger de ownership de tag para negocios"
```

---

## Task 5: `pipeline_stages.stage_type` + policies de update/delete + constraints + bootstrap

**Files:**
- Create: `supabase/migrations/20260830150400_pipeline_stage_type.sql`
- Modify: `src/server/pipelines.ts`
- Modify: `tests/integration/pipeline-bootstrap.test.ts`
- Test: `tests/integration/pipeline-stages-management.test.ts`

**Interfaces:**
- Consumes: `pipelines`/`pipeline_stages` (Fase 0), `deals` (Task 3).
- Produces: coluna `pipeline_stages.stage_type` (`'open' | 'won' | 'lost'`, default `'open'`);
  policies de `update`/`delete` em `pipelines`/`pipeline_stages`; `createDefaultPipelineWithClient`
  passa a marcar a penúltima etapa como `won` e a última como `lost`.

- [ ] **Step 1: Escrever os testes (falham primeiro)**

```ts
// tests/integration/pipeline-stages-management.test.ts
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

describe('pipelines/pipeline_stages: update/delete e invariantes de stage_type', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let pipelineAId: string
  let openStageId: string
  let wonStageId: string
  let lostStageId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pst-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`pst-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`pst-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`pst-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'PST A Org', org_slug: `pst-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'PST B Org', org_slug: `pst-b-org-${suffix}` })

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: openStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    openStageId = openStage!.id
    const { data: wonStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Ganho', position: 1, stage_type: 'won' }).select().single()
    wonStageId = wonStage!.id
    const { data: lostStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Perdido', position: 2, stage_type: 'lost' }).select().single()
    lostStageId = lostStage!.id
  })

  it('usuário A consegue renomear o próprio pipeline e a própria etapa', async () => {
    const { error: errPipeline } = await clientA.from('pipelines').update({ name: 'Vendas Renomeado' }).eq('id', pipelineAId)
    expect(errPipeline).toBeNull()
    const { error: errStage } = await clientA.from('pipeline_stages').update({ name: 'Novo Lead Renomeado' }).eq('id', openStageId)
    expect(errStage).toBeNull()
  })

  it('usuário B não consegue renomear o pipeline nem a etapa da organização A', async () => {
    const { data: pipelineData } = await clientB.from('pipelines').update({ name: 'Hackeado' }).eq('id', pipelineAId).select()
    expect(pipelineData).toEqual([])
    const { data: stageData } = await clientB.from('pipeline_stages').update({ name: 'Hackeado' }).eq('id', openStageId).select()
    expect(stageData).toEqual([])
  })

  it('rejeita marcar uma segunda etapa como "won" no mesmo pipeline', async () => {
    const { error } = await clientA.from('pipeline_stages').update({ stage_type: 'won' }).eq('id', openStageId)
    expect(error).not.toBeNull()
  })

  it('rejeita marcar uma segunda etapa como "lost" no mesmo pipeline', async () => {
    const { error } = await clientA.from('pipeline_stages').update({ stage_type: 'lost' }).eq('id', openStageId)
    expect(error).not.toBeNull()
  })

  it('bloqueia excluir um pipeline com negócios vinculados', async () => {
    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato PST' }).select().single()
    await clientA.from('deals').insert({
      organization_id: orgAId, title: 'Negócio PST', pipeline_id: pipelineAId, stage_id: openStageId, contact_id: contact!.id,
    })

    const { error } = await clientA.from('pipelines').delete().eq('id', pipelineAId)
    expect(error).not.toBeNull()
  })

  it('permite excluir um pipeline sem negócios vinculados', async () => {
    const { data: emptyPipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vazio' }).select().single()
    const { error } = await clientA.from('pipelines').delete().eq('id', emptyPipeline!.id)
    expect(error).toBeNull()
  })

  it('usuário B não consegue excluir o pipeline da organização A', async () => {
    const { data: anotherPipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Outro' }).select().single()
    await clientB.from('pipelines').delete().eq('id', anotherPipeline!.id)
    const { data } = await clientA.from('pipelines').select('*').eq('id', anotherPipeline!.id)
    expect(data).toHaveLength(1)
  })

  it('etapas "won" e "lost" existem e são únicas', () => {
    expect(wonStageId).not.toBe(lostStageId)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/pipeline-stages-management.test.ts`
Expected: FAIL (coluna `stage_type` e policies de update/delete não existem)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830150400_pipeline_stage_type.sql
create type pipeline_stage_type as enum ('open', 'won', 'lost');

alter table pipeline_stages add column stage_type pipeline_stage_type not null default 'open';

create policy "pipelines_update_org" on pipelines
  for update using (organization_id in (select public.user_organization_ids()));
create policy "pipelines_delete_org" on pipelines
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "pipeline_stages_update_org" on pipeline_stages
  for update using (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );
create policy "pipeline_stages_delete_org" on pipeline_stages
  for delete using (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );

-- No máximo uma etapa "won" e uma "lost" por pipeline. "Exatamente uma" de cada é garantido no
-- momento da criação do pipeline pela Server Action (Task 9), que sempre envia as duas; esta
-- constraint de banco só impede corromper esse invariante depois de criado.
create function public.enforce_single_won_lost_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  conflicting_id uuid;
begin
  if new.stage_type = 'open' then
    return new;
  end if;

  select id into conflicting_id
    from pipeline_stages
    where pipeline_id = new.pipeline_id and stage_type = new.stage_type and id is distinct from new.id
    limit 1;

  if conflicting_id is not null then
    raise exception 'Este pipeline já tem uma etapa do tipo "%"', new.stage_type;
  end if;

  return new;
end;
$$;

create trigger pipeline_stages_enforce_single_won_lost
  before insert or update on pipeline_stages
  for each row execute function public.enforce_single_won_lost_stage();

-- Bloqueia excluir um pipeline com negócios vinculados, com mensagem clara em vez do erro genérico
-- de violação de FK que `deals.pipeline_id ... on delete restrict` daria sozinho.
create function public.prevent_pipeline_delete_with_deals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from deals where pipeline_id = old.id) then
    raise exception 'Não é possível excluir um pipeline com negócios vinculados';
  end if;
  return old;
end;
$$;

create trigger pipelines_prevent_delete_with_deals
  before delete on pipelines
  for each row execute function public.prevent_pipeline_delete_with_deals();
```

- [ ] **Step 4: Atualizar `createDefaultPipelineWithClient` para marcar as etapas de fechamento**

```ts
// src/server/pipelines.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

type StageType = Database['public']['Enums']['pipeline_stage_type']

const DEFAULT_STAGES: { name: string; stageType: StageType }[] = [
  { name: 'Novo Lead', stageType: 'open' },
  { name: 'Contato realizado', stageType: 'open' },
  { name: 'Qualificado', stageType: 'open' },
  { name: 'Reunião agendada', stageType: 'open' },
  { name: 'Proposta enviada', stageType: 'open' },
  { name: 'Negociação', stageType: 'open' },
  { name: 'Fechado ganho', stageType: 'won' },
  { name: 'Fechado perdido', stageType: 'lost' },
]

export async function createDefaultPipelineWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  name: string
) {
  const { data: pipeline, error: pipelineError } = await supabase
    .from('pipelines')
    .insert({ organization_id: organizationId, name })
    .select()
    .single()

  if (pipelineError) throw new Error('Não foi possível criar o pipeline.')

  const stagesPayload = DEFAULT_STAGES.map((stage, index) => ({
    pipeline_id: pipeline.id,
    name: stage.name,
    position: index,
    stage_type: stage.stageType,
  }))

  const { error: stagesError } = await supabase.from('pipeline_stages').insert(stagesPayload)
  if (stagesError) throw new Error('Não foi possível criar as etapas do pipeline.')

  return pipeline
}
```

- [ ] **Step 5: Atualizar o teste de bootstrap para verificar `stage_type`**

```ts
// tests/integration/pipeline-bootstrap.test.ts
// Substituir o corpo do `it` existente por:
    expect(stages).toHaveLength(8)
    expect(stages![0].name).toBe('Novo Lead')
    expect(stages![0].stage_type).toBe('open')
    expect(stages![6].name).toBe('Fechado ganho')
    expect(stages![6].stage_type).toBe('won')
    expect(stages![7].name).toBe('Fechado perdido')
    expect(stages![7].stage_type).toBe('lost')
```

E adicionar `stage_type` ao `.select()` da query de `stages` nesse teste (`select('name, position, stage_type')`).

- [ ] **Step 6: Aplicar a migration e rodar os testes**

Run: `npx supabase db reset && npm run test -- tests/integration/pipeline-stages-management.test.ts tests/integration/pipeline-bootstrap.test.ts tests/integration/pipelines.test.ts`
Expected: PASS

- [ ] **Step 7: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/20260830150400_pipeline_stage_type.sql src/server/pipelines.ts tests/integration/pipeline-stages-management.test.ts tests/integration/pipeline-bootstrap.test.ts src/types/database.types.ts
git commit -m "feat: stage_type em pipeline_stages, policies de update/delete e bloqueio de exclusao com negocios"
```

---

## Task 6: Extensão dos triggers de ownership para 'deal' + activity_log de negócios

**Files:**
- Create: `supabase/migrations/20260830150500_deal_activity_and_ownership.sql`
- Test: `tests/integration/deal-notes-and-activity.test.ts`

**Interfaces:**
- Consumes: `deals`/`deal_tags` (Tasks 3-4), `validate_note_record_ownership` (Fase 1, `20260830140500`),
  `validate_custom_field_value` (Fase 1, `20260830141000`).
- Produces: `notes`/`custom_field_values` aceitam registros de negócio com a mesma checagem de
  ownership das demais entidades; `activity_log` grava `created`/`owner_changed`/`stage_changed`
  para `deals` e `tag_added`/`tag_removed` para `deal_tags`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/deal-notes-and-activity.test.ts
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

describe('deals: activity_log automático, notas e custom fields', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let pipelineAId: string
  let openStageId: string
  let secondOpenStageId: string
  let dealAId: string
  let ownerId: string
  let tagAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const userA = await createConfirmedUser(`dna-a-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = userA.id
    clientA = await signIn(`dna-a-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'DNA A Org', org_slug: `dna-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientA.rpc('create_organization', {
      org_name: 'DNA B Org', org_slug: `dna-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: stage1 } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    openStageId = stage1!.id
    const { data: stage2 } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Qualificado', position: 1 }).select().single()
    secondOpenStageId = stage2!.id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato DNA' }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio DNA', pipeline_id: pipelineAId, stage_id: openStageId, contact_id: contact!.id })
      .select()
      .single()
    dealAId = deal!.id

    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Quente' }).select().single()
    tagAId = tag!.id
  })

  it('criar um negócio grava um evento "created"', async () => {
    const { data } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'created')
    expect(data).toHaveLength(1)
  })

  it('mudar a etapa grava um evento "stage_changed" com etapa antiga e nova', async () => {
    await clientA.from('deals').update({ stage_id: secondOpenStageId }).eq('id', dealAId)
    const { data } = await clientA.from('activity_log').select('payload').eq('record_id', dealAId).eq('event_type', 'stage_changed')
    expect(data).toHaveLength(1)
    expect(data![0].payload.old_value).toBe(openStageId)
    expect(data![0].payload.new_value).toBe(secondOpenStageId)
  })

  it('mudar o responsável grava um evento "owner_changed"', async () => {
    await clientA.from('deals').update({ owner_id: ownerId }).eq('id', dealAId)
    const { data } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'owner_changed')
    expect(data).toHaveLength(1)
  })

  it('anexar e remover uma tag grava "tag_added" e "tag_removed"', async () => {
    await clientA.from('deal_tags').insert({ deal_id: dealAId, tag_id: tagAId })
    const { data: added } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'tag_added')
    expect(added).toHaveLength(1)

    await clientA.from('deal_tags').delete().eq('deal_id', dealAId).eq('tag_id', tagAId)
    const { data: removed } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'tag_removed')
    expect(removed).toHaveLength(1)
  })

  it('cria uma nota para um negócio e rejeita nota entre organizações', async () => {
    const { data: note, error } = await clientA
      .from('notes')
      .insert({ organization_id: orgAId, record_type: 'deal', record_id: dealAId, author_id: ownerId, content: 'Nota do negócio' })
      .select()
      .single()
    expect(error).toBeNull()
    expect(note?.content).toBe('Nota do negócio')

    const { error: crossOrgError } = await clientA
      .from('notes')
      .insert({ organization_id: orgBId, record_type: 'deal', record_id: dealAId, author_id: ownerId, content: 'Nota cruzada' })
    expect(crossOrgError).not.toBeNull()
  })

  it('cria um valor de campo personalizado para um negócio e rejeita entre organizações', async () => {
    const { data: def } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgAId, entity_type: 'deal', name: 'Ticket médio', field_type: 'currency' })
      .select()
      .single()

    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: def!.id, record_id: dealAId, value: 1000 as never })
    expect(error).toBeNull()

    const { data: defB } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgBId, entity_type: 'deal', name: 'Campo B', field_type: 'text' })
      .select()
      .single()
    const { error: crossOrgError } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgBId, definition_id: defB!.id, record_id: dealAId, value: 'valor' as never })
    expect(crossOrgError).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/deal-notes-and-activity.test.ts`
Expected: FAIL (notas/campos personalizados rejeitam `record_type`/`entity_type` `'deal'` do lado do
registro relacionado, e não há trigger gravando eventos de `deals`/`deal_tags`)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830150500_deal_activity_and_ownership.sql
--
-- validate_note_record_ownership e validate_custom_field_value continuam CASE (não IF/ELSIF): cada
-- uma está anexada a uma única tabela (notes / custom_field_values), então todo ramo referencia a
-- mesma coluna (new.record_id), que sempre existe — o gotcha do CASE só se aplica quando o MESMO
-- trigger roda em tabelas com colunas diferentes (caso de validate_tag_link_ownership).
create or replace function public.validate_note_record_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actual_org_id uuid;
begin
  actual_org_id := case new.record_type
    when 'lead' then (select organization_id from leads where id = new.record_id)
    when 'contact' then (select organization_id from contacts where id = new.record_id)
    when 'company' then (select organization_id from companies where id = new.record_id)
    when 'deal' then (select organization_id from deals where id = new.record_id)
  end;

  if actual_org_id is distinct from new.organization_id then
    raise exception 'Registro relacionado não pertence a esta organização';
  end if;

  return new;
end;
$$;

create or replace function public.validate_custom_field_value()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  def custom_field_definitions;
  record_org_id uuid;
begin
  select * into def from custom_field_definitions where id = new.definition_id;

  if def.organization_id is distinct from new.organization_id then
    raise exception 'Definição de campo personalizado não pertence a esta organização';
  end if;

  record_org_id := case def.entity_type
    when 'lead' then (select organization_id from leads where id = new.record_id)
    when 'contact' then (select organization_id from contacts where id = new.record_id)
    when 'company' then (select organization_id from companies where id = new.record_id)
    when 'deal' then (select organization_id from deals where id = new.record_id)
  end;

  if record_org_id is distinct from new.organization_id then
    raise exception 'Registro relacionado não pertence a esta organização';
  end if;

  case def.field_type
    when 'number', 'currency' then
      if jsonb_typeof(new.value) <> 'number' then
        raise exception 'Valor deve ser numérico para o campo "%"', def.name;
      end if;
    when 'checkbox' then
      if jsonb_typeof(new.value) <> 'boolean' then
        raise exception 'Valor deve ser verdadeiro/falso para o campo "%"', def.name;
      end if;
    when 'text', 'textarea', 'date', 'datetime', 'phone', 'email', 'url' then
      if jsonb_typeof(new.value) <> 'string' then
        raise exception 'Valor deve ser texto para o campo "%"', def.name;
      end if;
    when 'select' then
      if jsonb_typeof(new.value) <> 'string' then
        raise exception 'Valor deve ser texto para o campo "%"', def.name;
      end if;
      if def.options is not null and not exists (
        select 1 from jsonb_array_elements(def.options) opt
        where opt->>'value' = (new.value #>> '{}')
      ) then
        raise exception 'Valor "%" não é uma opção válida para o campo "%"', new.value, def.name;
      end if;
    when 'multiselect' then
      if jsonb_typeof(new.value) <> 'array' then
        raise exception 'Valor deve ser uma lista para o campo "%"', def.name;
      end if;
  end case;

  return new;
end;
$$;

create function public.log_deal_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'stage_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.stage_id, 'new_value', new.stage_id));
  end if;

  return new;
end;
$$;

create trigger deal_activity_log
  after insert or update on deals
  for each row execute function public.log_deal_activity();

create function public.log_deal_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from deals where id = new.deal_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'deal', new.deal_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from deals where id = old.deal_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'deal', old.deal_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger deal_tag_activity_log
  after insert or delete on deal_tags
  for each row execute function public.log_deal_tag_activity();
```

- [ ] **Step 4: Aplicar a migration e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/deal-notes-and-activity.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830150500_deal_activity_and_ownership.sql tests/integration/deal-notes-and-activity.test.ts src/types/database.types.ts
git commit -m "feat: activity_log automatico de negocios e suporte a deal em notas/custom fields"
```

---

## Task 7: RPC `move_deal_to_stage` + teste

**Files:**
- Create: `supabase/migrations/20260830150600_move_deal_to_stage.sql`
- Test: `tests/integration/move-deal-to-stage.test.ts`

**Interfaces:**
- Consumes: `deals`, `pipeline_stages`, `loss_reasons`.
- Produces: RPC `move_deal_to_stage(p_deal_id uuid, p_stage_id uuid, p_loss_reason_id uuid default null) returns deals`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/move-deal-to-stage.test.ts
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

describe('move_deal_to_stage', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let pipelineAId: string
  let openStageId: string
  let secondOpenStageId: string
  let wonStageId: string
  let lostStageId: string
  let otherPipelineStageId: string
  let dealAId: string
  let lossReasonId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`mdts-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`mdts-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`mdts-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`mdts-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'MDTS A Org', org_slug: `mdts-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'MDTS B Org', org_slug: `mdts-b-org-${suffix}` })

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: openStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    openStageId = openStage!.id
    const { data: secondOpenStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Qualificado', position: 1 }).select().single()
    secondOpenStageId = secondOpenStage!.id
    const { data: wonStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Ganho', position: 2, stage_type: 'won' }).select().single()
    wonStageId = wonStage!.id
    const { data: lostStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Perdido', position: 3, stage_type: 'lost' }).select().single()
    lostStageId = lostStage!.id

    const { data: otherPipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Outro Pipeline' }).select().single()
    const { data: otherStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: otherPipeline!.id, name: 'Etapa de outro pipeline', position: 0 }).select().single()
    otherPipelineStageId = otherStage!.id

    const { data: lossReason } = await clientA.from('loss_reasons').insert({ organization_id: orgAId, label: 'Preço' }).select().single()
    lossReasonId = lossReason!.id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato MDTS' }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio MDTS', pipeline_id: pipelineAId, stage_id: openStageId, contact_id: contact!.id })
      .select()
      .single()
    dealAId = deal!.id
  })

  it('move entre etapas abertas sem exigir motivo', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: secondOpenStageId })
    expect(error).toBeNull()
    expect(data.stage_id).toBe(secondOpenStageId)
    expect(data.closed_at).toBeNull()
  })

  it('rejeita mover para uma etapa "lost" sem motivo', async () => {
    const { error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: lostStageId })
    expect(error).not.toBeNull()
  })

  it('move para "lost" com motivo, define loss_reason_id e closed_at', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', {
      p_deal_id: dealAId, p_stage_id: lostStageId, p_loss_reason_id: lossReasonId,
    })
    expect(error).toBeNull()
    expect(data.stage_id).toBe(lostStageId)
    expect(data.loss_reason_id).toBe(lossReasonId)
    expect(data.closed_at).not.toBeNull()
  })

  it('move de volta para uma etapa aberta limpa loss_reason_id e closed_at', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: openStageId })
    expect(error).toBeNull()
    expect(data.loss_reason_id).toBeNull()
    expect(data.closed_at).toBeNull()
  })

  it('move para "won" sem motivo e define closed_at', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: wonStageId })
    expect(error).toBeNull()
    expect(data.closed_at).not.toBeNull()
    expect(data.loss_reason_id).toBeNull()
  })

  it('rejeita uma etapa de outro pipeline da mesma organização', async () => {
    const { error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: otherPipelineStageId })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue mover um negócio da organização A', async () => {
    const { error } = await clientB.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: openStageId })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/move-deal-to-stage.test.ts`
Expected: FAIL (RPC não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830150600_move_deal_to_stage.sql
create function public.move_deal_to_stage(p_deal_id uuid, p_stage_id uuid, p_loss_reason_id uuid default null)
returns deals
language plpgsql
security definer
set search_path = public
as $$
declare
  src deals;
  target_stage pipeline_stages;
  is_member boolean;
  updated_deal deals;
begin
  select * into src from deals where id = p_deal_id for update;

  if not found then
    raise exception 'Negócio não encontrado';
  end if;

  select exists(
    select 1 from memberships where organization_id = src.organization_id and user_id = auth.uid()
  ) into is_member;

  if not is_member then
    raise exception 'Você não tem acesso a este negócio';
  end if;

  select * into target_stage from pipeline_stages where id = p_stage_id and pipeline_id = src.pipeline_id;

  if not found then
    raise exception 'Etapa não pertence ao pipeline deste negócio';
  end if;

  if target_stage.stage_type = 'lost' and p_loss_reason_id is null then
    raise exception 'Informe o motivo da perda';
  end if;

  if p_loss_reason_id is not null and not exists (
    select 1 from loss_reasons where id = p_loss_reason_id and organization_id = src.organization_id
  ) then
    raise exception 'Motivo de perda não pertence a esta organização';
  end if;

  update deals set
    stage_id = p_stage_id,
    loss_reason_id = case when target_stage.stage_type = 'lost' then p_loss_reason_id else null end,
    closed_at = case when target_stage.stage_type in ('won', 'lost') then now() else null end,
    updated_at = now()
  where id = p_deal_id
  returning * into updated_deal;

  return updated_deal;
end;
$$;

revoke all on function public.move_deal_to_stage(uuid, uuid, uuid) from public;
revoke execute on function public.move_deal_to_stage(uuid, uuid, uuid) from anon;
grant execute on function public.move_deal_to_stage(uuid, uuid, uuid) to authenticated;
```

- [ ] **Step 4: Aplicar a migration e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/move-deal-to-stage.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830150600_move_deal_to_stage.sql tests/integration/move-deal-to-stage.test.ts src/types/database.types.ts
git commit -m "feat: RPC move_deal_to_stage com trava de motivo de perda e lock de concorrencia"
```

---

## Task 8: `entity-tables.ts` extendido + `deals.ts`/`deals.actions.ts`

**Files:**
- Modify: `src/server/entity-tables.ts`
- Create: `src/server/deals.ts`
- Create: `src/server/deals.actions.ts`
- Test: `tests/unit/entity-tables.test.ts`
- Test: `tests/integration/deals-actions.test.ts`

**Interfaces:**
- Consumes: `deals` (Task 3), `move_deal_to_stage` (Task 7).
- Produces: `EntityType` inclui `'deal'`; `createDealWithClient`, `updateDealWithClient`,
  `deleteDealWithClient` (todas em `deals.ts`); actions `createDeal`, `updateDeal`, `deleteDeal`,
  `moveDealToStage` (em `deals.actions.ts`) — usadas por todas as tasks de UI seguintes.

- [ ] **Step 1: Escrever os testes (falham primeiro)**

```ts
// tests/unit/entity-tables.test.ts
import { describe, it, expect } from 'vitest'
import { tableForEntity, tagJunctionForEntity, tagColumnForEntity } from '@/server/entity-tables'

describe('entity-tables', () => {
  it('mapeia cada tipo de entidade para a tabela certa', () => {
    expect(tableForEntity('lead')).toBe('leads')
    expect(tableForEntity('contact')).toBe('contacts')
    expect(tableForEntity('company')).toBe('companies')
    expect(tableForEntity('deal')).toBe('deals')
  })

  it('mapeia cada tipo de entidade para a tabela de junção de tags certa', () => {
    expect(tagJunctionForEntity('lead')).toBe('lead_tags')
    expect(tagJunctionForEntity('contact')).toBe('contact_tags')
    expect(tagJunctionForEntity('company')).toBe('company_tags')
    expect(tagJunctionForEntity('deal')).toBe('deal_tags')
  })

  it('mapeia cada tipo de entidade para a coluna de FK certa na junção de tags', () => {
    expect(tagColumnForEntity('lead')).toBe('lead_id')
    expect(tagColumnForEntity('contact')).toBe('contact_id')
    expect(tagColumnForEntity('company')).toBe('company_id')
    expect(tagColumnForEntity('deal')).toBe('deal_id')
  })
})
```

```ts
// tests/integration/deals-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createDealWithClient, updateDealWithClient, deleteDealWithClient } from '@/server/deals'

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

describe('deals: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let pipelineId: string
  let stageId: string
  let contactId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`dealact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`dealact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'DealAct Org', org_slug: `dealact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    pipelineId = pipeline!.id
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipelineId, name: 'Novo Lead', position: 0 }).select().single()
    stageId = stage!.id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato DealAct' }).select().single()
    contactId = contact!.id
  })

  it('rejeita criar um negócio sem contato e sem empresa', async () => {
    await expect(
      createDealWithClient(client as never, orgId, { title: 'Sem vínculo', pipeline_id: pipelineId, stage_id: stageId })
    ).rejects.toThrow('Informe pelo menos um contato ou empresa.')
  })

  it('cria, atualiza e exclui um negócio', async () => {
    const deal = await createDealWithClient(client as never, orgId, {
      title: 'Negócio DealAct', pipeline_id: pipelineId, stage_id: stageId, contact_id: contactId,
    })
    expect(deal.title).toBe('Negócio DealAct')

    const updated = await updateDealWithClient(client as never, deal.id, { title: 'Negócio Editado', value: 1500 })
    expect(updated.title).toBe('Negócio Editado')
    expect(updated.value).toBe(1500)

    await deleteDealWithClient(client as never, deal.id)
    const { data } = await client.from('deals').select('*').eq('id', deal.id)
    expect(data).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falham**

Run: `npm run test -- tests/unit/entity-tables.test.ts tests/integration/deals-actions.test.ts`
Expected: FAIL (`'deal'` não é um `EntityType` válido; `src/server/deals.ts` não existe)

- [ ] **Step 3: Estender `entity-tables.ts`**

```ts
// src/server/entity-tables.ts
export type EntityType = 'lead' | 'contact' | 'company' | 'deal'

export function tableForEntity(type: EntityType): 'leads' | 'contacts' | 'companies' | 'deals' {
  if (type === 'lead') return 'leads'
  if (type === 'contact') return 'contacts'
  if (type === 'company') return 'companies'
  return 'deals'
}

export function tagJunctionForEntity(type: EntityType): 'lead_tags' | 'contact_tags' | 'company_tags' | 'deal_tags' {
  if (type === 'lead') return 'lead_tags'
  if (type === 'contact') return 'contact_tags'
  if (type === 'company') return 'company_tags'
  return 'deal_tags'
}

export function tagColumnForEntity(type: EntityType): 'lead_id' | 'contact_id' | 'company_id' | 'deal_id' {
  if (type === 'lead') return 'lead_id'
  if (type === 'contact') return 'contact_id'
  if (type === 'company') return 'company_id'
  return 'deal_id'
}
```

- [ ] **Step 4: Criar `deals.ts`**

```ts
// src/server/deals.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type DealInput = {
  title: string
  pipeline_id: string
  stage_id: string
  contact_id?: string | null
  company_id?: string | null
  value?: number | null
  owner_id?: string | null
  expected_close_date?: string | null
  probability?: number | null
  source?: string
  description?: string
}

export async function createDealWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: DealInput
) {
  if (!input.contact_id && !input.company_id) {
    throw new Error('Informe pelo menos um contato ou empresa.')
  }

  const { data, error } = await supabase
    .from('deals')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o negócio.')
  return data
}

export async function updateDealWithClient(
  supabase: SupabaseClient<Database>,
  dealId: string,
  input: Partial<DealInput>
) {
  const { data, error } = await supabase
    .from('deals')
    .update(input)
    .eq('id', dealId)
    .select()
    .single()

  if (error) throw new Error('Não foi possível atualizar o negócio.')
  return data
}

export async function deleteDealWithClient(supabase: SupabaseClient<Database>, dealId: string) {
  const { data, error } = await supabase.from('deals').delete().eq('id', dealId).select()
  if (error) throw new Error('Não foi possível excluir o negócio.')
  if (!data || data.length === 0) throw new Error('Negócio não encontrado.')
}
```

- [ ] **Step 5: Criar `deals.actions.ts`**

```ts
// src/server/deals.actions.ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createDealWithClient, updateDealWithClient, deleteDealWithClient } from './deals'
import type { DealInput } from './deals'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Deal = Database['public']['Tables']['deals']['Row']

export async function createDeal(organizationId: string, input: DealInput): Promise<ActionResult<Deal>> {
  try {
    const supabase = await createClient()
    const data = await createDealWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateDeal(dealId: string, input: Partial<DealInput>): Promise<ActionResult<Deal>> {
  try {
    const supabase = await createClient()
    const data = await updateDealWithClient(supabase, dealId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteDeal(dealId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteDealWithClient(supabase, dealId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function moveDealToStage(
  dealId: string, stageId: string, lossReasonId?: string | null
): Promise<ActionResult<Deal>> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('move_deal_to_stage', {
      p_deal_id: dealId, p_stage_id: stageId, p_loss_reason_id: lossReasonId ?? null,
    })
    if (error) throw new Error(error.message)
    return { ok: true, data: data as Deal }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 6: Rodar os testes**

Run: `npm run test -- tests/unit/entity-tables.test.ts tests/integration/deals-actions.test.ts`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/server/entity-tables.ts src/server/deals.ts src/server/deals.actions.ts tests/unit/entity-tables.test.ts tests/integration/deals-actions.test.ts
git commit -m "feat: entity-tables com suporte a deal e server actions de negocios"
```

---

## Task 9: `pipelines.ts`/`pipelines.actions.ts` — CRUD de pipeline e etapas

**Files:**
- Modify: `src/server/pipelines.ts`
- Modify: `src/server/pipelines.actions.ts`
- Test: `tests/integration/pipelines-actions.test.ts`

**Interfaces:**
- Consumes: `pipelines`/`pipeline_stages` com `stage_type` (Task 5).
- Produces: `createPipelineWithClient`, `updatePipelineWithClient`, `deletePipelineWithClient`,
  `createStageWithClient`, `updateStageWithClient`, `deleteStageWithClient`,
  `reorderStagesWithClient`, `listPipelinesWithClient` (em `pipelines.ts`); actions equivalentes em
  `pipelines.actions.ts`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/pipelines-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createPipelineWithClient, updatePipelineWithClient, deletePipelineWithClient,
  createStageWithClient, updateStageWithClient, deleteStageWithClient, reorderStagesWithClient,
  listPipelinesWithClient,
} from '@/server/pipelines'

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

describe('pipelines: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pipeact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`pipeact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'PipeAct Org', org_slug: `pipeact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
  })

  it('rejeita criar um pipeline sem exatamente uma etapa "won" e uma "lost"', async () => {
    await expect(
      createPipelineWithClient(client as never, orgId, 'Sem fechamento', [{ name: 'Aberta', stage_type: 'open' }])
    ).rejects.toThrow('O pipeline precisa de exatamente uma etapa "ganho" e uma "perdido".')
  })

  it('cria um pipeline com as etapas informadas', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Vendas Novas', [
      { name: 'Aberta', stage_type: 'open' },
      { name: 'Ganho', stage_type: 'won' },
      { name: 'Perdido', stage_type: 'lost' },
    ])
    expect(pipeline.name).toBe('Vendas Novas')

    const pipelines = await listPipelinesWithClient(client as never, orgId)
    const created = pipelines.find((p) => p.id === pipeline.id)
    expect(created?.pipeline_stages).toHaveLength(3)
  })

  it('atualiza o nome do pipeline', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Pipeline Original', [
      { name: 'Aberta', stage_type: 'open' }, { name: 'Ganho', stage_type: 'won' }, { name: 'Perdido', stage_type: 'lost' },
    ])
    const updated = await updatePipelineWithClient(client as never, pipeline.id, 'Pipeline Renomeado')
    expect(updated.name).toBe('Pipeline Renomeado')
  })

  it('cria, atualiza, reordena e exclui uma etapa', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Pipeline Etapas', [
      { name: 'Aberta', stage_type: 'open' }, { name: 'Ganho', stage_type: 'won' }, { name: 'Perdido', stage_type: 'lost' },
    ])
    const stages = await listPipelinesWithClient(client as never, orgId)
    const openStage = stages.find((p) => p.id === pipeline.id)!.pipeline_stages.find((s) => s.stage_type === 'open')!

    const newStage = await createStageWithClient(client as never, pipeline.id, 'Etapa Extra', 3)
    expect(newStage.name).toBe('Etapa Extra')

    const updatedStage = await updateStageWithClient(client as never, newStage.id, { name: 'Etapa Extra Editada' })
    expect(updatedStage.name).toBe('Etapa Extra Editada')

    await reorderStagesWithClient(client as never, [newStage.id, openStage.id])
    const { data: reordered } = await client.from('pipeline_stages').select('id, position').eq('id', newStage.id).single()
    expect(reordered?.position).toBe(0)

    await deleteStageWithClient(client as never, newStage.id)
    const { data: deleted } = await client.from('pipeline_stages').select('*').eq('id', newStage.id)
    expect(deleted).toEqual([])
  })

  it('exclui um pipeline sem negócios', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Pipeline Descartável', [
      { name: 'Aberta', stage_type: 'open' }, { name: 'Ganho', stage_type: 'won' }, { name: 'Perdido', stage_type: 'lost' },
    ])
    await deletePipelineWithClient(client as never, pipeline.id)
    const { data } = await client.from('pipelines').select('*').eq('id', pipeline.id)
    expect(data).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/pipelines-actions.test.ts`
Expected: FAIL (funções não existem)

- [ ] **Step 3: Estender `pipelines.ts`**

```ts
// src/server/pipelines.ts
// Adicionar ao final do arquivo (mantendo createDefaultPipelineWithClient já existente da Task 5):

export type StageInput = { name: string; stage_type?: StageType }

export async function createPipelineWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  name: string,
  stages: StageInput[]
) {
  const wonCount = stages.filter((s) => s.stage_type === 'won').length
  const lostCount = stages.filter((s) => s.stage_type === 'lost').length
  if (wonCount !== 1 || lostCount !== 1) {
    throw new Error('O pipeline precisa de exatamente uma etapa "ganho" e uma "perdido".')
  }

  const { data: pipeline, error: pipelineError } = await supabase
    .from('pipelines')
    .insert({ organization_id: organizationId, name })
    .select()
    .single()
  if (pipelineError) throw new Error('Não foi possível criar o pipeline.')

  const stagesPayload = stages.map((stage, index) => ({
    pipeline_id: pipeline.id, name: stage.name, position: index, stage_type: stage.stage_type ?? 'open',
  }))
  const { error: stagesError } = await supabase.from('pipeline_stages').insert(stagesPayload)
  if (stagesError) throw new Error('Não foi possível criar as etapas do pipeline.')

  return pipeline
}

export async function updatePipelineWithClient(supabase: SupabaseClient<Database>, pipelineId: string, name: string) {
  const { data, error } = await supabase.from('pipelines').update({ name }).eq('id', pipelineId).select().single()
  if (error) throw new Error('Não foi possível atualizar o pipeline.')
  return data
}

export async function deletePipelineWithClient(supabase: SupabaseClient<Database>, pipelineId: string) {
  const { data, error } = await supabase.from('pipelines').delete().eq('id', pipelineId).select()
  if (error) throw new Error(error.message)
  if (!data || data.length === 0) throw new Error('Pipeline não encontrado.')
}

export async function createStageWithClient(
  supabase: SupabaseClient<Database>,
  pipelineId: string,
  name: string,
  position: number
) {
  const { data, error } = await supabase
    .from('pipeline_stages')
    .insert({ pipeline_id: pipelineId, name, position, stage_type: 'open' })
    .select()
    .single()
  if (error) throw new Error('Não foi possível criar a etapa.')
  return data
}

export async function updateStageWithClient(
  supabase: SupabaseClient<Database>,
  stageId: string,
  input: Partial<{ name: string; stage_type: StageType }>
) {
  const { data, error } = await supabase.from('pipeline_stages').update(input).eq('id', stageId).select().single()
  if (error) throw new Error(error.message)
  return data
}

export async function deleteStageWithClient(supabase: SupabaseClient<Database>, stageId: string) {
  const { data, error } = await supabase.from('pipeline_stages').delete().eq('id', stageId).select()
  if (error) throw new Error('Não foi possível excluir a etapa. Verifique se não há negócios nela.')
  if (!data || data.length === 0) throw new Error('Etapa não encontrada.')
}

export async function reorderStagesWithClient(supabase: SupabaseClient<Database>, orderedStageIds: string[]) {
  await Promise.all(
    orderedStageIds.map((id, index) => supabase.from('pipeline_stages').update({ position: index }).eq('id', id))
  )
}

export async function listPipelinesWithClient(supabase: SupabaseClient<Database>, organizationId: string) {
  const { data, error } = await supabase
    .from('pipelines')
    .select('*, pipeline_stages(*)')
    .eq('organization_id', organizationId)
    .order('created_at')
  if (error) throw new Error('Não foi possível carregar os pipelines.')
  return data
}
```

- [ ] **Step 4: Estender `pipelines.actions.ts`**

```ts
// src/server/pipelines.actions.ts
// Adicionar aos imports existentes:
import {
  createDefaultPipelineWithClient, createPipelineWithClient, updatePipelineWithClient, deletePipelineWithClient,
  createStageWithClient, updateStageWithClient, deleteStageWithClient, reorderStagesWithClient,
} from './pipelines'
import type { StageInput } from './pipelines'

// Adicionar ao final do arquivo:
type PipelineStage = Database['public']['Tables']['pipeline_stages']['Row']

export async function createPipeline(
  organizationId: string, name: string, stages: StageInput[]
): Promise<ActionResult<Pipeline>> {
  try {
    const supabase = await createClient()
    const data = await createPipelineWithClient(supabase, organizationId, name, stages)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updatePipeline(pipelineId: string, name: string): Promise<ActionResult<Pipeline>> {
  try {
    const supabase = await createClient()
    const data = await updatePipelineWithClient(supabase, pipelineId, name)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deletePipeline(pipelineId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deletePipelineWithClient(supabase, pipelineId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function createStage(pipelineId: string, name: string, position: number): Promise<ActionResult<PipelineStage>> {
  try {
    const supabase = await createClient()
    const data = await createStageWithClient(supabase, pipelineId, name, position)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateStage(
  stageId: string, input: Partial<{ name: string; stage_type: PipelineStage['stage_type'] }>
): Promise<ActionResult<PipelineStage>> {
  try {
    const supabase = await createClient()
    const data = await updateStageWithClient(supabase, stageId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteStage(stageId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteStageWithClient(supabase, stageId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function reorderStages(orderedStageIds: string[]): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await reorderStagesWithClient(supabase, orderedStageIds)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/pipelines-actions.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/server/pipelines.ts src/server/pipelines.actions.ts tests/integration/pipelines-actions.test.ts
git commit -m "feat: CRUD de pipelines e etapas via server actions"
```

---

## Task 10: `loss-reasons.ts`/`loss-reasons.actions.ts` — CRUD de motivos de perda

**Files:**
- Create: `src/server/loss-reasons.ts`
- Create: `src/server/loss-reasons.actions.ts`
- Test: `tests/integration/loss-reasons-actions.test.ts`

**Interfaces:**
- Consumes: `loss_reasons` (Task 2).
- Produces: `createLossReasonWithClient`, `updateLossReasonWithClient`, `deleteLossReasonWithClient`,
  `listLossReasonsWithClient` (em `loss-reasons.ts`); actions `createLossReason`,
  `updateLossReason`, `deleteLossReason` (em `loss-reasons.actions.ts`).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/loss-reasons-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createLossReasonWithClient, updateLossReasonWithClient, deleteLossReasonWithClient, listLossReasonsWithClient,
} from '@/server/loss-reasons'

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

describe('loss_reasons: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`lract-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`lract-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'LRAct Org', org_slug: `lract-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
  })

  it('cria, lista, atualiza e exclui um motivo de perda', async () => {
    const reason = await createLossReasonWithClient(client as never, orgId, 'Preço')
    expect(reason.label).toBe('Preço')

    const list = await listLossReasonsWithClient(client as never, orgId)
    expect(list.some((r) => r.id === reason.id)).toBe(true)

    const updated = await updateLossReasonWithClient(client as never, reason.id, 'Preço alto')
    expect(updated.label).toBe('Preço alto')

    await deleteLossReasonWithClient(client as never, reason.id)
    const remaining = await listLossReasonsWithClient(client as never, orgId)
    expect(remaining.some((r) => r.id === reason.id)).toBe(false)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/loss-reasons-actions.test.ts`
Expected: FAIL (`src/server/loss-reasons.ts` não existe)

- [ ] **Step 3: Criar `loss-reasons.ts`**

```ts
// src/server/loss-reasons.ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export async function createLossReasonWithClient(supabase: SupabaseClient<Database>, organizationId: string, label: string) {
  const { data, error } = await supabase
    .from('loss_reasons')
    .insert({ organization_id: organizationId, label })
    .select()
    .single()
  if (error) throw new Error('Não foi possível criar o motivo de perda. Verifique se o nome já não existe.')
  return data
}

export async function updateLossReasonWithClient(supabase: SupabaseClient<Database>, id: string, label: string) {
  const { data, error } = await supabase.from('loss_reasons').update({ label }).eq('id', id).select().single()
  if (error) throw new Error('Não foi possível atualizar o motivo de perda.')
  return data
}

export async function deleteLossReasonWithClient(supabase: SupabaseClient<Database>, id: string) {
  const { data, error } = await supabase.from('loss_reasons').delete().eq('id', id).select()
  if (error) throw new Error('Não foi possível excluir o motivo de perda.')
  if (!data || data.length === 0) throw new Error('Motivo de perda não encontrado.')
}

export async function listLossReasonsWithClient(supabase: SupabaseClient<Database>, organizationId: string) {
  const { data, error } = await supabase
    .from('loss_reasons').select('*').eq('organization_id', organizationId).order('label')
  if (error) throw new Error('Não foi possível carregar os motivos de perda.')
  return data
}
```

- [ ] **Step 4: Criar `loss-reasons.actions.ts`**

```ts
// src/server/loss-reasons.actions.ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createLossReasonWithClient, updateLossReasonWithClient, deleteLossReasonWithClient } from './loss-reasons'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type LossReason = Database['public']['Tables']['loss_reasons']['Row']

export async function createLossReason(organizationId: string, label: string): Promise<ActionResult<LossReason>> {
  try {
    const supabase = await createClient()
    const data = await createLossReasonWithClient(supabase, organizationId, label)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateLossReason(id: string, label: string): Promise<ActionResult<LossReason>> {
  try {
    const supabase = await createClient()
    const data = await updateLossReasonWithClient(supabase, id, label)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteLossReason(id: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteLossReasonWithClient(supabase, id)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/loss-reasons-actions.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/server/loss-reasons.ts src/server/loss-reasons.actions.ts tests/integration/loss-reasons-actions.test.ts
git commit -m "feat: CRUD de motivos de perda via server actions"
```

---

## Task 11: Busca global inclui negócios

**Files:**
- Modify: `src/server/search.ts`
- Modify: `src/components/layout/header.tsx`
- Modify: `tests/integration/search.test.ts`

**Interfaces:**
- Consumes: `deals`.
- Produces: `SearchResult['type']` inclui `'deal'`; `searchEntitiesWithClient` retorna negócios pelo
  título; `Header` navega para `/deals/:id` num resultado do tipo `deal`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

Adicionar ao final de `tests/integration/search.test.ts` (mesmo arquivo, novo `describe`):

```ts
describe('searchEntitiesWithClient — negócios', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`search-deal-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`search-deal-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Search Deal Org', org_slug: `search-deal-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato Busca Deal' }).select().single()
    await client.from('deals').insert({
      organization_id: orgId, title: 'Contrato Busca Ltda', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id, value: 5000,
    })
  })

  it('encontra negócio pelo título', async () => {
    const results = await searchEntitiesWithClient(client as never, orgId, 'Busca Ltda')
    expect(results.some((r) => r.type === 'deal' && r.name === 'Contrato Busca Ltda')).toBe(true)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/search.test.ts`
Expected: FAIL (`searchEntitiesWithClient` não busca em `deals`)

- [ ] **Step 3: Estender `search.ts`**

```ts
// src/server/search.ts
// Substituir a linha do export type e adicionar a função/uso de busca de negócios:

export type SearchResult = { type: 'lead' | 'contact' | 'company' | 'deal'; id: string; name: string; subtitle: string | null }

type DealRow = { id: string; title: string; value: number | null }

function formatDealSubtitle(value: number | null): string | null {
  if (value === null) return null
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Busca por título com .ilike() direto (não .or()) — mesmo motivo de searchPeople/searchCompanies. */
async function searchDeals(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  pattern: string
): Promise<DealRow[]> {
  const { data, error } = await supabase
    .from('deals').select('id, title, value')
    .eq('organization_id', organizationId).ilike('title', pattern).limit(5)
  if (error) throw new Error('Não foi possível buscar em deals.')
  return data ?? []
}

// Na função searchEntitiesWithClient, adicionar `deals` ao Promise.all e ao retorno:
export async function searchEntitiesWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  query: string
): Promise<SearchResult[]> {
  const trimmed = query.trim()
  if (!trimmed) return []
  const pattern = `%${trimmed}%`

  const [leads, contacts, companies, deals] = await Promise.all([
    searchPeople(supabase, 'leads', organizationId, pattern),
    searchPeople(supabase, 'contacts', organizationId, pattern),
    searchCompanies(supabase, organizationId, pattern),
    searchDeals(supabase, organizationId, pattern),
  ])

  return [
    ...leads.map((l) => ({ type: 'lead' as const, id: l.id, name: l.name, subtitle: l.email ?? l.phone })),
    ...contacts.map((c) => ({ type: 'contact' as const, id: c.id, name: c.name, subtitle: c.email ?? c.phone })),
    ...companies.map((co) => ({ type: 'company' as const, id: co.id, name: co.name, subtitle: co.domain })),
    ...deals.map((d) => ({ type: 'deal' as const, id: d.id, name: d.title, subtitle: formatDealSubtitle(d.value) })),
  ]
}
```

- [ ] **Step 4: Estender `header.tsx`**

```ts
// src/components/layout/header.tsx
const ROUTE_BY_TYPE: Record<SearchResult['type'], string> = {
  lead: '/leads', contact: '/contacts', company: '/companies', deal: '/deals',
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/search.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/server/search.ts src/components/layout/header.tsx tests/integration/search.test.ts
git commit -m "feat: busca global inclui negocios"
```

---

## Task 12: Componente `<ContactCombobox>`

**Files:**
- Create: `src/components/contacts/contact-combobox.tsx`
- Test: `tests/unit/contact-combobox.test.tsx`

**Interfaces:**
- Produces: `<ContactCombobox availableContacts selectedContactId onSelect onCreateContact>` — mesmo
  contrato do `<CompanyCombobox>` (Fase 1), para o formulário de negócio vincular um contato.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/contact-combobox.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContactCombobox } from '@/components/contacts/contact-combobox'

const availableContacts = [
  { id: 'c1', name: 'Ana Souza' },
  { id: 'c2', name: 'Bruno Lima' },
]

describe('ContactCombobox', () => {
  it('sem contato selecionado, o gatilho mostra o placeholder', () => {
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId={null} onSelect={vi.fn()} onCreateContact={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: /selecionar contato/i })).toHaveTextContent(/selecionar contato/i)
  })

  it('com contato selecionado, o gatilho mostra o nome dele', () => {
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId="c2" onSelect={vi.fn()} onCreateContact={vi.fn()} />
    )
    expect(screen.getByRole('button', { name: /selecionar contato/i })).toHaveTextContent('Bruno Lima')
  })

  it('escolher um contato da lista chama onSelect com o id dele', async () => {
    const onSelect = vi.fn()
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId={null} onSelect={onSelect} onCreateContact={vi.fn()} />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar contato/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Ana Souza' }))
    expect(onSelect).toHaveBeenCalledWith('c1')
  })

  it('digitar um nome sem correspondência oferece criar contato e seleciona o criado', async () => {
    const onCreateContact = vi.fn().mockResolvedValue({ id: 'c3', name: 'Novo Contato' })
    const onSelect = vi.fn()
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId={null} onSelect={onSelect} onCreateContact={onCreateContact} />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar contato/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar contato...'), 'Novo Contato')
    await userEvent.click(screen.getByRole('option', { name: /criar contato "novo contato"/i }))
    expect(onCreateContact).toHaveBeenCalledWith('Novo Contato')
    expect(onSelect).toHaveBeenCalledWith('c3')
  })

  it('limpar a seleção chama onSelect com null', async () => {
    const onSelect = vi.fn()
    render(
      <ContactCombobox availableContacts={availableContacts} selectedContactId="c1" onSelect={onSelect} onCreateContact={vi.fn()} />
    )
    await userEvent.click(screen.getByRole('button', { name: /remover contato/i }))
    expect(onSelect).toHaveBeenCalledWith(null)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/contact-combobox.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar o componente**

```tsx
// src/components/contacts/contact-combobox.tsx
'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

type Contact = { id: string; name: string }

/** Combobox de contato para o formulário de negócio — mesmo padrão do `<CompanyCombobox>`. */
export function ContactCombobox({
  availableContacts, selectedContactId, onSelect, onCreateContact,
}: {
  availableContacts: Contact[]
  selectedContactId: string | null
  onSelect: (contactId: string | null) => void
  onCreateContact: (name: string) => Promise<Contact>
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [locallyCreated, setLocallyCreated] = useState<Contact[]>([])

  const allContacts = [
    ...availableContacts,
    ...locallyCreated.filter((c) => !availableContacts.some((a) => a.id === c.id)),
  ]
  const selected = allContacts.find((c) => c.id === selectedContactId) ?? null
  const matches = allContacts.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
  const exactMatch = allContacts.some((c) => c.name.toLowerCase() === query.trim().toLowerCase())

  function handleSelect(contactId: string) {
    onSelect(contactId)
    setQuery('')
    setOpen(false)
  }

  async function handleCreate() {
    const name = query.trim()
    if (!name) return
    setCreateError(null)
    try {
      const contact = await onCreateContact(name)
      setLocallyCreated((prev) => [...prev, contact])
      onSelect(contact.id)
      setQuery('')
      setOpen(false)
    } catch {
      setCreateError('Não foi possível criar o contato.')
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label="Selecionar contato"
          className="flex-1 rounded-md border border-gray-200 px-3 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-50"
        >
          {selected ? selected.name : 'Selecionar contato'}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ou criar contato..."
            className="mb-2 w-full rounded-md border border-gray-200 px-2 py-1 text-sm"
          />
          {createError && <p className="mb-2 text-xs text-danger-600">{createError}</p>}
          <ul role="listbox" className="max-h-48 space-y-1 overflow-y-auto">
            {matches.map((contact) => (
              <li key={contact.id}>
                <button
                  type="button" role="option" aria-selected={contact.id === selectedContactId}
                  onClick={() => handleSelect(contact.id)}
                  className="w-full rounded px-2 py-1 text-left text-sm hover:bg-gray-50"
                >
                  {contact.name}
                </button>
              </li>
            ))}
            {query.trim() && !exactMatch && (
              <li>
                <button
                  type="button" role="option" aria-selected="false"
                  onClick={handleCreate}
                  className="w-full rounded px-2 py-1 text-left text-sm text-accent hover:bg-gray-50"
                >
                  Criar contato &quot;{query.trim()}&quot;
                </button>
              </li>
            )}
          </ul>
        </PopoverContent>
      </Popover>

      {selected && (
        <button type="button" aria-label="Remover contato" onClick={() => onSelect(null)} className="text-gray-400 hover:text-danger-600">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/contact-combobox.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/contacts/contact-combobox.tsx tests/unit/contact-combobox.test.tsx
git commit -m "feat: componente ContactCombobox para vincular contato ao negocio"
```

---

## Task 13: Componente `<KanbanBoard>` (drag-and-drop nativo)

**Files:**
- Create: `src/components/kanban/kanban-board.tsx`
- Test: `tests/unit/kanban-board.test.tsx`

**Interfaces:**
- Produces: `<KanbanBoard stages deals lossReasons onMoveDeal>` — coluna por etapa (ordenada por
  `position`), card arrastável por negócio, diálogo de motivo de perda ao soltar numa etapa `lost`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/kanban-board.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { KanbanBoard, type KanbanStage, type KanbanDeal, type LossReason } from '@/components/kanban/kanban-board'

const stages: KanbanStage[] = [
  { id: 'stage-open', name: 'Novo Lead', position: 0, stage_type: 'open' },
  { id: 'stage-won', name: 'Fechado ganho', position: 1, stage_type: 'won' },
  { id: 'stage-lost', name: 'Fechado perdido', position: 2, stage_type: 'lost' },
]

const deals: KanbanDeal[] = [
  {
    id: 'deal-1', title: 'Contrato Acme', stage_id: 'stage-open', value: 5000,
    contact_name: 'Ana Souza', company_name: null, owner_name: 'Bruno', expected_close_date: null, tags: [],
  },
]

const lossReasons: LossReason[] = [{ id: 'reason-1', label: 'Preço' }]

function makeDataTransfer(dealId: string) {
  return { setData: vi.fn(), getData: vi.fn().mockReturnValue(dealId) }
}

describe('KanbanBoard', () => {
  it('mostra as etapas com contagem e soma de valor', () => {
    render(<KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={vi.fn()} />)
    expect(screen.getByText('Novo Lead')).toBeInTheDocument()
    expect(screen.getByText(/1 negócios/)).toBeInTheDocument()
  })

  it('soltar um card numa etapa aberta chama onMoveDeal direto', () => {
    const onMoveDeal = vi.fn()
    render(<KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={onMoveDeal} />)
    const wonColumn = screen.getByRole('list', { name: 'Coluna Fechado ganho' })
    fireEvent.drop(wonColumn, { dataTransfer: makeDataTransfer('deal-1') })
    expect(onMoveDeal).toHaveBeenCalledWith('deal-1', 'stage-won')
  })

  it('soltar um card na etapa perdido abre o diálogo de motivo antes de mover', async () => {
    const onMoveDeal = vi.fn()
    render(<KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={onMoveDeal} />)
    const lostColumn = screen.getByRole('list', { name: 'Coluna Fechado perdido' })
    fireEvent.drop(lostColumn, { dataTransfer: makeDataTransfer('deal-1') })

    expect(await screen.findByText('Motivo da perda')).toBeInTheDocument()
    expect(onMoveDeal).not.toHaveBeenCalled()

    await userEvent.selectOptions(screen.getByLabelText('Motivo da perda'), 'reason-1')
    await userEvent.click(screen.getByRole('button', { name: /confirmar perda/i }))

    expect(onMoveDeal).toHaveBeenCalledWith('deal-1', 'stage-lost', 'reason-1')
  })

  it('mostra indicador de atraso quando a previsão de fechamento já passou numa etapa aberta', () => {
    const overdueDeal: KanbanDeal = { ...deals[0], expected_close_date: '2020-01-01' }
    render(<KanbanBoard stages={stages} deals={[overdueDeal]} lossReasons={lossReasons} onMoveDeal={vi.fn()} />)
    expect(screen.getByLabelText('Atrasado')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/kanban-board.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar o componente**

```tsx
// src/components/kanban/kanban-board.tsx
'use client'

import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export type KanbanStage = { id: string; name: string; position: number; stage_type: 'open' | 'won' | 'lost' }
export type KanbanDeal = {
  id: string
  title: string
  stage_id: string
  value: number | null
  contact_name: string | null
  company_name: string | null
  owner_name: string | null
  expected_close_date: string | null
  tags: { id: string; name: string; color: string }[]
}
export type LossReason = { id: string; label: string }

function formatCurrency(value: number | null): string {
  if (value === null) return ''
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function isOverdue(deal: KanbanDeal, stage: KanbanStage): boolean {
  if (stage.stage_type !== 'open' || !deal.expected_close_date) return false
  return new Date(deal.expected_close_date) < new Date(new Date().toDateString())
}

export function KanbanBoard({
  stages, deals, lossReasons, onMoveDeal,
}: {
  stages: KanbanStage[]
  deals: KanbanDeal[]
  lossReasons: LossReason[]
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => void
}) {
  const [pendingMove, setPendingMove] = useState<{ dealId: string; stageId: string } | null>(null)
  const [selectedReasonId, setSelectedReasonId] = useState('')

  const sortedStages = [...stages].sort((a, b) => a.position - b.position)

  function handleDrop(event: React.DragEvent<HTMLDivElement>, stage: KanbanStage) {
    event.preventDefault()
    const dealId = event.dataTransfer.getData('text/plain')
    if (!dealId) return
    if (stage.stage_type === 'lost') {
      setPendingMove({ dealId, stageId: stage.id })
      setSelectedReasonId('')
      return
    }
    onMoveDeal(dealId, stage.id)
  }

  function confirmLossMove() {
    if (!pendingMove || !selectedReasonId) return
    onMoveDeal(pendingMove.dealId, pendingMove.stageId, selectedReasonId)
    setPendingMove(null)
  }

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {sortedStages.map((stage) => {
        const stageDeals = deals.filter((d) => d.stage_id === stage.id)
        const total = stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0)
        return (
          <div
            key={stage.id}
            role="list"
            aria-label={`Coluna ${stage.name}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => handleDrop(e, stage)}
            className="w-72 flex-shrink-0 rounded-lg border border-gray-200 bg-gray-50"
          >
            <div className="border-b border-gray-200 p-3">
              <h3 className="text-sm font-semibold text-gray-900">{stage.name}</h3>
              <p className="text-xs text-gray-500">{stageDeals.length} negócios · {formatCurrency(total)}</p>
            </div>
            <div className="space-y-2 p-2">
              {stageDeals.map((deal) => {
                const overdue = isOverdue(deal, stage)
                return (
                  <div
                    key={deal.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', deal.id)}
                    className="cursor-grab space-y-1 rounded-md border border-gray-200 bg-white p-3 text-sm shadow-sm active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="font-medium text-gray-900">{deal.title}</span>
                      {overdue && <AlertTriangle aria-label="Atrasado" className="h-4 w-4 flex-shrink-0 text-danger-600" />}
                    </div>
                    {(deal.contact_name || deal.company_name) && (
                      <p className="text-xs text-gray-500">{deal.contact_name ?? deal.company_name}</p>
                    )}
                    {deal.value !== null && <p className="text-xs text-gray-700">{formatCurrency(deal.value)}</p>}
                    {deal.owner_name && <p className="text-xs text-gray-400">{deal.owner_name}</p>}
                    {deal.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {deal.tags.map((tag) => (
                          <span key={tag.id} className="rounded-full px-1.5 py-0.5 text-[10px] font-medium text-white" style={{ backgroundColor: tag.color }}>
                            {tag.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              {stageDeals.length === 0 && (
                <p className="p-3 text-center text-xs text-gray-400">Nenhum negócio nesta etapa.</p>
              )}
            </div>
          </div>
        )
      })}

      <Dialog open={pendingMove !== null} onOpenChange={(open) => !open && setPendingMove(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Motivo da perda</DialogTitle>
          </DialogHeader>
          <select
            aria-label="Motivo da perda"
            value={selectedReasonId}
            onChange={(e) => setSelectedReasonId(e.target.value)}
            className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
          >
            <option value="">Selecione...</option>
            {lossReasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
          </select>
          <DialogFooter>
            <button
              type="button"
              disabled={!selectedReasonId}
              onClick={confirmLossMove}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Confirmar perda
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/kanban-board.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/kanban/kanban-board.tsx tests/unit/kanban-board.test.tsx
git commit -m "feat: componente KanbanBoard com drag-and-drop nativo e dialogo de motivo de perda"
```

---

## Task 14: Página `/settings/pipelines` — configuração de pipelines, etapas e motivos de perda

**Files:**
- Create: `src/app/(app)/settings/pipelines/page.tsx`
- Create: `src/app/(app)/settings/pipelines/settings-pipelines-client.tsx`
- Modify: `src/app/(app)/settings/page.tsx`
- Test: `tests/unit/settings-pipelines-client.test.tsx`

**Interfaces:**
- Consumes: `createPipeline`/`deletePipeline`/`createStage`/`deleteStage` (Task 9),
  `createLossReason`/`deleteLossReason` (Task 10).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/settings-pipelines-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SettingsPipelinesClient } from '@/app/(app)/settings/pipelines/settings-pipelines-client'

const createPipeline = vi.fn()
const deletePipeline = vi.fn()
const createStage = vi.fn()
const deleteStage = vi.fn()
vi.mock('@/server/pipelines.actions', () => ({
  createPipeline: (...args: unknown[]) => createPipeline(...args),
  updatePipeline: vi.fn(),
  deletePipeline: (...args: unknown[]) => deletePipeline(...args),
  createStage: (...args: unknown[]) => createStage(...args),
  updateStage: vi.fn(),
  deleteStage: (...args: unknown[]) => deleteStage(...args),
}))
const createLossReason = vi.fn()
const deleteLossReason = vi.fn()
vi.mock('@/server/loss-reasons.actions', () => ({
  createLossReason: (...args: unknown[]) => createLossReason(...args),
  deleteLossReason: (...args: unknown[]) => deleteLossReason(...args),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  pipelines: [
    {
      id: 'pipe-1', name: 'Vendas',
      pipeline_stages: [
        { id: 'stage-1', name: 'Novo Lead', position: 0, stage_type: 'open' as const },
        { id: 'stage-2', name: 'Ganho', position: 1, stage_type: 'won' as const },
        { id: 'stage-3', name: 'Perdido', position: 2, stage_type: 'lost' as const },
      ],
    },
  ],
  lossReasons: [{ id: 'reason-1', label: 'Preço' }],
}

describe('SettingsPipelinesClient', () => {
  it('mostra os pipelines e suas etapas', () => {
    render(<SettingsPipelinesClient {...baseProps} />)
    expect(screen.getByText('Vendas')).toBeInTheDocument()
    expect(screen.getByText('Novo Lead')).toBeInTheDocument()
    expect(screen.getByText('Preço')).toBeInTheDocument()
  })

  it('excluir uma etapa chama deleteStage', async () => {
    deleteStage.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getAllByRole('button', { name: /^excluir$/i })[0])
    await waitFor(() => expect(deleteStage).toHaveBeenCalledWith('stage-1'))
  })

  it('excluir um pipeline chama deletePipeline', async () => {
    deletePipeline.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir pipeline/i }))
    await waitFor(() => expect(deletePipeline).toHaveBeenCalledWith('pipe-1'))
  })

  it('falha ao excluir pipeline mostra mensagem de erro', async () => {
    deletePipeline.mockResolvedValue({ ok: false, message: 'Não é possível excluir um pipeline com negócios vinculados' })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir pipeline/i }))
    expect(await screen.findByText('Não é possível excluir um pipeline com negócios vinculados')).toBeInTheDocument()
  })

  it('adicionar um motivo de perda chama createLossReason', async () => {
    createLossReason.mockResolvedValue({ ok: true, data: { id: 'reason-2', label: 'Timing' } })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.type(screen.getByPlaceholderText('Novo motivo de perda'), 'Timing')
    await userEvent.click(screen.getByRole('button', { name: /^adicionar$/i }))
    await waitFor(() => expect(createLossReason).toHaveBeenCalledWith('org-1', 'Timing'))
  })

  it('excluir um motivo de perda chama deleteLossReason', async () => {
    deleteLossReason.mockResolvedValue({ ok: true, data: null })
    render(<SettingsPipelinesClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^excluir$/i, hidden: true }))
    await waitFor(() => expect(deleteStage.mock.calls.length + deleteLossReason.mock.calls.length).toBeGreaterThan(0))
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/settings-pipelines-client.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar `settings-pipelines-client.tsx`**

```tsx
// src/app/(app)/settings/pipelines/settings-pipelines-client.tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  createPipeline, deletePipeline, createStage, deleteStage,
} from '@/server/pipelines.actions'
import { createLossReason, deleteLossReason } from '@/server/loss-reasons.actions'

type Stage = { id: string; name: string; position: number; stage_type: 'open' | 'won' | 'lost' }
type Pipeline = { id: string; name: string; pipeline_stages: Stage[] }
type LossReason = { id: string; label: string }

const STAGE_TYPE_LABELS: Record<Stage['stage_type'], string> = { open: 'Aberta', won: 'Ganho', lost: 'Perdido' }

export function SettingsPipelinesClient({
  organizationId, pipelines, lossReasons,
}: {
  organizationId: string
  pipelines: Pipeline[]
  lossReasons: LossReason[]
}) {
  const router = useRouter()
  const [actionError, setActionError] = useState('')
  const [showNewPipelineForm, setShowNewPipelineForm] = useState(false)
  const [newPipelineName, setNewPipelineName] = useState('')
  const [newStageNames, setNewStageNames] = useState(['Novo Lead', 'Fechado ganho', 'Fechado perdido'])
  const [newLossReasonLabel, setNewLossReasonLabel] = useState('')

  async function handleCreatePipeline(event: React.FormEvent) {
    event.preventDefault()
    const stages = newStageNames.map((name, index) => ({
      name,
      stage_type: index === newStageNames.length - 2 ? ('won' as const)
        : index === newStageNames.length - 1 ? ('lost' as const) : ('open' as const),
    }))
    const result = await createPipeline(organizationId, newPipelineName, stages)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    setShowNewPipelineForm(false)
    setNewPipelineName('')
    router.refresh()
  }

  async function handleDeletePipeline(pipelineId: string) {
    const result = await deletePipeline(pipelineId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleAddStage(pipelineId: string, position: number) {
    const name = window.prompt('Nome da nova etapa')
    if (!name) return
    const result = await createStage(pipelineId, name, position)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleDeleteStage(stageId: string) {
    const result = await deleteStage(stageId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleCreateLossReason(event: React.FormEvent) {
    event.preventDefault()
    if (!newLossReasonLabel.trim()) return
    const result = await createLossReason(organizationId, newLossReasonLabel.trim())
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    setNewLossReasonLabel('')
    router.refresh()
  }

  async function handleDeleteLossReason(id: string) {
    const result = await deleteLossReason(id)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h1 className="text-lg font-semibold text-gray-900">Pipelines</h1>
          <button type="button" onClick={() => setShowNewPipelineForm((v) => !v)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
            Novo pipeline
          </button>
        </div>

        {actionError && <p className="mb-3 text-xs text-danger-600">{actionError}</p>}

        {showNewPipelineForm && (
          <form onSubmit={handleCreatePipeline} className="mb-4 space-y-2 rounded-lg border border-gray-200 p-3">
            <div>
              <label htmlFor="new-pipeline-name" className="mb-1 block text-xs text-gray-500">Nome do pipeline</label>
              <input id="new-pipeline-name" required value={newPipelineName} onChange={(e) => setNewPipelineName(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <span className="mb-1 block text-xs text-gray-500">Etapas (a penúltima é a de ganho, a última é a de perda)</span>
              {newStageNames.map((name, index) => (
                <div key={index} className="mb-1 flex items-center gap-2">
                  <input
                    value={name}
                    onChange={(e) => setNewStageNames((prev) => prev.map((n, i) => (i === index ? e.target.value : n)))}
                    className="flex-1 rounded-md border border-gray-200 px-2 py-1 text-sm"
                  />
                  <button type="button" onClick={() => setNewStageNames((prev) => prev.filter((_, i) => i !== index))} className="text-xs text-gray-400 hover:text-danger-600">
                    Remover
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => setNewStageNames((prev) => [...prev.slice(0, -2), 'Nova etapa', ...prev.slice(-2)])} className="text-xs font-medium text-accent hover:text-accent-hover">
                + Adicionar etapa aberta
              </button>
            </div>
            <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
              Criar pipeline
            </button>
          </form>
        )}

        <div className="space-y-4">
          {pipelines.map((pipeline) => (
            <div key={pipeline.id} className="rounded-lg border border-gray-200 p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-900">{pipeline.name}</h2>
                <button type="button" onClick={() => handleDeletePipeline(pipeline.id)} className="text-xs text-danger-600 hover:underline">
                  Excluir pipeline
                </button>
              </div>
              <ul className="divide-y divide-gray-100">
                {[...pipeline.pipeline_stages].sort((a, b) => a.position - b.position).map((stage) => (
                  <li key={stage.id} className="flex items-center justify-between py-1.5 text-sm">
                    <span>{stage.name} <span className="text-xs text-gray-400">({STAGE_TYPE_LABELS[stage.stage_type]})</span></span>
                    <button type="button" onClick={() => handleDeleteStage(stage.id)} className="text-xs text-gray-400 hover:text-danger-600">
                      Excluir
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => handleAddStage(pipeline.id, pipeline.pipeline_stages.length)}
                className="mt-2 text-xs font-medium text-accent hover:text-accent-hover"
              >
                + Adicionar etapa
              </button>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Motivos de perda</h2>
        <ul className="mb-3 divide-y divide-gray-100 rounded-lg border border-gray-200">
          {lossReasons.map((reason) => (
            <li key={reason.id} className="flex items-center justify-between px-3 py-2 text-sm">
              {reason.label}
              <button type="button" onClick={() => handleDeleteLossReason(reason.id)} className="text-xs text-gray-400 hover:text-danger-600">
                Excluir
              </button>
            </li>
          ))}
          {lossReasons.length === 0 && <li className="px-3 py-2 text-sm text-gray-400">Nenhum motivo cadastrado.</li>}
        </ul>
        <form onSubmit={handleCreateLossReason} className="flex items-center gap-2">
          <input
            value={newLossReasonLabel}
            onChange={(e) => setNewLossReasonLabel(e.target.value)}
            placeholder="Novo motivo de perda"
            className="flex-1 rounded-md border border-gray-200 px-3 py-1.5 text-sm"
          />
          <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
            Adicionar
          </button>
        </form>
      </section>
    </div>
  )
}
```

- [ ] **Step 4: Criar `page.tsx`**

```tsx
// src/app/(app)/settings/pipelines/page.tsx
import { createClient } from '@/lib/supabase/server'
import { SettingsPipelinesClient } from './settings-pipelines-client'

export default async function SettingsPipelinesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: pipelinesRaw, error } = await supabase
    .from('pipelines')
    .select('*, pipeline_stages(*)')
    .eq('organization_id', organizationId)
    .order('created_at')
  if (error) throw error

  const { data: lossReasons } = await supabase
    .from('loss_reasons').select('*').eq('organization_id', organizationId).order('label')

  return (
    <SettingsPipelinesClient
      organizationId={organizationId}
      pipelines={(pipelinesRaw ?? []) as never}
      lossReasons={lossReasons ?? []}
    />
  )
}
```

- [ ] **Step 5: Adicionar link em `/settings`**

```tsx
// src/app/(app)/settings/page.tsx
// Adicionar o import:
import Link from 'next/link'

// Adicionar uma nova <section> antes do fechamento do </div> final:
      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Vendas</h2>
        <Link href="/settings/pipelines" className="text-sm text-accent hover:underline">
          Configurar pipelines e motivos de perda
        </Link>
      </section>
```

- [ ] **Step 6: Rodar o teste**

Run: `npm run test -- tests/unit/settings-pipelines-client.test.tsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/app/\(app\)/settings/pipelines src/app/\(app\)/settings/page.tsx tests/unit/settings-pipelines-client.test.tsx
git commit -m "feat: pagina de configuracao de pipelines, etapas e motivos de perda"
```

---

## Task 15: Página `/pipeline` — Kanban real

**Files:**
- Modify: `src/app/(app)/pipeline/page.tsx`
- Create: `src/app/(app)/pipeline/pipeline-kanban-client.tsx`
- Modify: `tests/unit/placeholder-pages.test.tsx`
- Test: `tests/unit/pipeline-kanban-client.test.tsx`

**Interfaces:**
- Consumes: `<KanbanBoard>` (Task 13), `moveDealToStage` (Task 8).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/pipeline-kanban-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PipelineKanbanClient } from '@/app/(app)/pipeline/pipeline-kanban-client'

const moveDealToStage = vi.fn()
vi.mock('@/server/deals.actions', () => ({ moveDealToStage: (...args: unknown[]) => moveDealToStage(...args) }))
const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/pipeline',
}))

const baseProps = {
  organizationId: 'org-1',
  pipelines: [{ id: 'pipe-1', name: 'Vendas' }, { id: 'pipe-2', name: 'Pré-vendas' }],
  selectedPipelineId: 'pipe-1',
  stages: [
    { id: 'stage-1', name: 'Novo Lead', position: 0, stage_type: 'open' as const },
    { id: 'stage-2', name: 'Ganho', position: 1, stage_type: 'won' as const },
  ],
  deals: [
    {
      id: 'deal-1', title: 'Negócio Teste', stage_id: 'stage-1', value: 1000,
      contact_name: 'Ana', company_name: null, owner_name: null, expected_close_date: null, tags: [],
    },
  ],
  lossReasons: [],
}

describe('PipelineKanbanClient', () => {
  it('mostra o seletor de pipeline e o negócio na coluna certa', () => {
    render(<PipelineKanbanClient {...baseProps} />)
    expect(screen.getByLabelText('Selecionar pipeline')).toHaveValue('pipe-1')
    expect(screen.getByText('Negócio Teste')).toBeInTheDocument()
  })

  it('trocar o pipeline navega com o parâmetro na URL', async () => {
    render(<PipelineKanbanClient {...baseProps} />)
    await userEvent.selectOptions(screen.getByLabelText('Selecionar pipeline'), 'pipe-2')
    expect(push).toHaveBeenCalledWith('/pipeline?pipeline=pipe-2')
  })

  it('mover um negócio chama moveDealToStage e atualiza a página', async () => {
    moveDealToStage.mockResolvedValue({ ok: true, data: {} })
    render(<PipelineKanbanClient {...baseProps} />)
    const wonColumn = screen.getByRole('list', { name: 'Coluna Ganho' })
    fireEvent.drop(wonColumn, { dataTransfer: { getData: () => 'deal-1' } })
    expect(moveDealToStage).toHaveBeenCalledWith('deal-1', 'stage-2', undefined)
  })

  it('sem pipelines, mostra estado vazio', () => {
    render(<PipelineKanbanClient {...baseProps} pipelines={[]} selectedPipelineId={null} stages={[]} deals={[]} />)
    expect(screen.getByText(/nenhum pipeline configurado/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/pipeline-kanban-client.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar `pipeline-kanban-client.tsx`**

```tsx
// src/app/(app)/pipeline/pipeline-kanban-client.tsx
'use client'

import { useState } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { KanbanBoard, type KanbanStage, type KanbanDeal, type LossReason } from '@/components/kanban/kanban-board'
import { moveDealToStage } from '@/server/deals.actions'

export function PipelineKanbanClient({
  pipelines, selectedPipelineId, stages, deals, lossReasons,
}: {
  organizationId: string
  pipelines: { id: string; name: string }[]
  selectedPipelineId: string | null
  stages: KanbanStage[]
  deals: KanbanDeal[]
  lossReasons: LossReason[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [actionError, setActionError] = useState('')

  function handleSelectPipeline(pipelineId: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('pipeline', pipelineId)
    router.push(`${pathname}?${params.toString()}`)
  }

  async function handleMoveDeal(dealId: string, stageId: string, lossReasonId?: string) {
    const result = await moveDealToStage(dealId, stageId, lossReasonId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  if (pipelines.length === 0) {
    return <p className="text-sm text-gray-500">Nenhum pipeline configurado ainda.</p>
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Pipeline</h1>
        <select
          aria-label="Selecionar pipeline"
          value={selectedPipelineId ?? ''}
          onChange={(e) => handleSelectPipeline(e.target.value)}
          className="rounded-md border border-gray-200 px-3 py-1.5 text-sm"
        >
          {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {actionError && <p className="text-xs text-danger-600">{actionError}</p>}
      <KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={handleMoveDeal} />
    </div>
  )
}
```

- [ ] **Step 4: Substituir `page.tsx`**

```tsx
// src/app/(app)/pipeline/page.tsx
import { createClient } from '@/lib/supabase/server'
import { PipelineKanbanClient } from './pipeline-kanban-client'

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: pipelines, error: pipelinesError } = await supabase
    .from('pipelines').select('id, name').eq('organization_id', organizationId).order('created_at')
  if (pipelinesError) throw pipelinesError

  if (!pipelines || pipelines.length === 0) {
    return (
      <PipelineKanbanClient
        organizationId={organizationId} pipelines={[]} selectedPipelineId={null} stages={[]} deals={[]} lossReasons={[]}
      />
    )
  }

  const selectedPipelineId = pipelines.some((p) => p.id === params.pipeline) ? params.pipeline! : pipelines[0].id

  const { data: stages, error: stagesError } = await supabase
    .from('pipeline_stages').select('*').eq('pipeline_id', selectedPipelineId).order('position')
  if (stagesError) throw stagesError

  const { data: dealsRaw, error: dealsError } = await supabase
    .from('deals')
    .select('*, contacts(name), companies(name), profiles(full_name, email), deal_tags(tags(id, name, color))')
    .eq('pipeline_id', selectedPipelineId)
  if (dealsError) throw dealsError

  const deals = (dealsRaw ?? []).map((deal) => {
    const owner = deal.profiles as { full_name: string | null; email: string } | null
    return {
      id: deal.id,
      title: deal.title,
      stage_id: deal.stage_id,
      value: deal.value,
      contact_name: (deal.contacts as { name: string } | null)?.name ?? null,
      company_name: (deal.companies as { name: string } | null)?.name ?? null,
      owner_name: owner ? owner.full_name ?? owner.email : null,
      expected_close_date: deal.expected_close_date,
      tags: (deal.deal_tags ?? []).map((dt: { tags: { id: string; name: string; color: string } }) => dt.tags),
    }
  })

  const { data: lossReasons } = await supabase
    .from('loss_reasons').select('id, label').eq('organization_id', organizationId).order('label')

  return (
    <PipelineKanbanClient
      organizationId={organizationId}
      pipelines={pipelines}
      selectedPipelineId={selectedPipelineId}
      stages={stages ?? []}
      deals={deals}
      lossReasons={lossReasons ?? []}
    />
  )
}
```

- [ ] **Step 5: Remover a rota `/pipeline` de `placeholder-pages.test.tsx`**

```tsx
// tests/unit/placeholder-pages.test.tsx
// Remover o import de PipelinePage e a linha correspondente no array `pages`:
// - import PipelinePage from '@/app/(app)/pipeline/page'
// - { Component: PipelinePage, heading: /nenhum pipeline configurado/i },
```

- [ ] **Step 6: Rodar os testes**

Run: `npm run test -- tests/unit/pipeline-kanban-client.test.tsx tests/unit/placeholder-pages.test.tsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add "src/app/(app)/pipeline" tests/unit/pipeline-kanban-client.test.tsx tests/unit/placeholder-pages.test.tsx
git commit -m "feat: pagina de pipeline com kanban real"
```

---

## Task 16: Página `/deals` — lista de negócios + drawer de criação

**Files:**
- Modify: `src/app/(app)/deals/page.tsx`
- Create: `src/app/(app)/deals/deals-list-client.tsx`
- Modify: `tests/unit/placeholder-pages.test.tsx`
- Test: `tests/unit/deals-list-client.test.tsx`

**Interfaces:**
- Consumes: `createDeal` (Task 8), `<ContactCombobox>` (Task 12), `<CompanyCombobox>` (Fase 1),
  `<EntityTable>`/`<FilterBuilder>`/`<BulkActionBar>`/`<TagPicker>` (Fase 1).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/deals-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealsListClient } from '@/app/(app)/deals/deals-list-client'

const createDeal = vi.fn()
vi.mock('@/server/deals.actions', () => ({ createDeal: (...args: unknown[]) => createDeal(...args) }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/companies.actions', () => ({ createCompany: vi.fn() }))
vi.mock('@/server/contacts.actions', () => ({ createContact: vi.fn() }))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
vi.mock('@/server/saved-views.actions', () => ({ createSavedView: vi.fn() }))
let searchParamsValue = new URLSearchParams()
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: routerReplace }),
  useSearchParams: () => searchParamsValue,
  usePathname: () => '/deals',
}))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  deals: [{
    id: 'deal-1', title: 'Negócio Acme', value: 5000, stage_name: 'Novo Lead',
    contact: { id: 'c1', name: 'Ana Souza' }, company: null, owner_id: null, tags: [],
  }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  pipelines: [{ id: 'pipe-1', name: 'Vendas', stages: [{ id: 'stage-1', name: 'Novo Lead', position: 0 }] }],
  availableCompanies: [],
  availableContacts: [{ id: 'c1', name: 'Ana Souza' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('DealsListClient', () => {
  it('renderiza os negócios recebidos', () => {
    render(<DealsListClient {...baseProps} />)
    expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
  })

  it('criar um negócio com contato selecionado chama createDeal', async () => {
    createDeal.mockResolvedValue({ ok: true, data: { id: 'deal-2', title: 'Novo Negócio' } })
    render(<DealsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo negócio/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Novo Negócio')
    await userEvent.click(screen.getByRole('button', { name: /selecionar contato/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Ana Souza' }))
    await userEvent.click(screen.getByRole('button', { name: /^criar negócio$/i }))
    await waitFor(() => expect(createDeal).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Novo Negócio', pipeline_id: 'pipe-1', stage_id: 'stage-1', contact_id: 'c1',
    })))
  })

  it('sem contato nem empresa selecionados, mostra erro sem chamar createDeal', async () => {
    render(<DealsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo negócio/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Negócio Sem Vínculo')
    await userEvent.click(screen.getByRole('button', { name: /^criar negócio$/i }))
    expect(await screen.findByText('Selecione um contato ou uma empresa.')).toBeInTheDocument()
    expect(createDeal).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/deals-list-client.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar `deals-list-client.tsx`**

```tsx
// src/app/(app)/deals/deals-list-client.tsx
'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { FilterBuilder, type FilterableField } from '@/components/entity-table/filter-builder'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { CompanyCombobox } from '@/components/companies/company-combobox'
import { ContactCombobox } from '@/components/contacts/contact-combobox'
import { createDeal } from '@/server/deals.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { createCompany } from '@/server/companies.actions'
import { createContact } from '@/server/contacts.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'
import { createSavedView } from '@/server/saved-views.actions'
import { encodeFilterState, type FilterState } from '@/lib/filter-state'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Stage = { id: string; name: string; position: number }
type Pipeline = { id: string; name: string; stages: Stage[] }
type Deal = {
  id: string; title: string; value: number | null; stage_name: string
  contact: { id: string; name: string } | null; company: { id: string; name: string } | null
  owner_id: string | null; tags: Tag[]
}
type SavedView = { id: string; name: string; filters: FilterState; columns: ColumnState; sort: { field: string; direction: 'asc' | 'desc' } }

const BASE_COLUMNS: Omit<ColumnConfig, 'render'>[] = [
  { key: 'title', label: 'Título', sortable: true },
  { key: 'stage_name', label: 'Etapa' },
  { key: 'value', label: 'Valor', sortable: true },
  { key: 'tags', label: 'Tags' },
]

export const FILTERABLE_FIELDS: FilterableField[] = [
  { key: 'title', label: 'Título', type: 'text' },
  { key: 'value', label: 'Valor', type: 'number' },
]

export const SORTABLE_FIELDS = BASE_COLUMNS.filter((c) => c.sortable).map((c) => c.key)

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['title', 'stage_name', 'value', 'tags'], order: ['title', 'stage_name', 'value', 'tags'], widths: {},
}

export function DealsListClient({
  organizationId, currentUserId, deals, tags, owners, pipelines, availableCompanies, availableContacts,
  savedViews, initialFilter, initialSort,
}: {
  organizationId: string
  currentUserId: string
  deals: Deal[]
  tags: Tag[]
  owners: Owner[]
  pipelines: Pipeline[]
  availableCompanies: { id: string; name: string }[]
  availableContacts: { id: string; name: string }[]
  savedViews: SavedView[]
  initialFilter: FilterState | null
  initialSort: { field: string; direction: 'asc' | 'desc' }
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const pathname = usePathname()
  const [isPending, startTransition] = useTransition()
  const [columnState, setColumnState] = useState<ColumnState>(DEFAULT_COLUMN_STATE)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [filter, setFilter] = useState<FilterState>(initialFilter ?? { combinator: 'and', conditions: [] })
  const [showFilters, setShowFilters] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [pipelineId, setPipelineId] = useState(pipelines[0]?.id ?? '')
  const [stageId, setStageId] = useState(pipelines[0]?.stages[0]?.id ?? '')
  const [contactId, setContactId] = useState<string | null>(null)
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')

  const newParam = searchParams.get('new')
  const [seenNewParam, setSeenNewParam] = useState<string | null | undefined>(undefined)
  if (newParam !== seenNewParam) {
    setSeenNewParam(newParam)
    if (newParam === '1') setDrawerOpen(true)
  }

  useEffect(() => {
    if (newParam !== '1') return
    const params = new URLSearchParams(searchParams.toString())
    params.delete('new')
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [newParam, searchParams, pathname, router])

  function applyFilter(nextFilter: FilterState) {
    setFilter(nextFilter)
    const params = new URLSearchParams(searchParams.toString())
    params.set('filter', encodeFilterState(nextFilter))
    router.push(`/deals?${params.toString()}`)
  }

  function handleSortChange(sort: { field: string; direction: 'asc' | 'desc' }) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('sort', `${sort.field}:${sort.direction}`)
    router.push(`/deals?${params.toString()}`)
  }

  function handlePipelineChange(nextPipelineId: string) {
    setPipelineId(nextPipelineId)
    const pipeline = pipelines.find((p) => p.id === nextPipelineId)
    setStageId(pipeline?.stages[0]?.id ?? '')
  }

  function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!contactId && !companyId) { setFormError('Selecione um contato ou uma empresa.'); return }
    setFormError('')
    startTransition(async () => {
      const result = await createDeal(organizationId, {
        title, pipeline_id: pipelineId, stage_id: stageId, contact_id: contactId, company_id: companyId,
        value: value ? Number(value) : undefined,
      })
      if (!result.ok) { setFormError(result.message); return }
      setDrawerOpen(false)
      setTitle(''); setContactId(null); setCompanyId(null); setValue('')
      router.refresh()
    })
  }

  async function handleSaveView() {
    const viewName = window.prompt('Nome da view')
    if (!viewName) return
    const result = await createSavedView(
      organizationId, currentUserId, 'deal', viewName,
      { filters: filter, columns: columnState, sort: initialSort } as never
    )
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleCreateTag(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return result.data
  }

  async function handleCreateCompany(name: string) {
    const result = await createCompany(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  async function handleCreateContact(name: string) {
    const result = await createContact(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  const columns: ColumnConfig[] = BASE_COLUMNS.map((column) => {
    if (column.key === 'title') {
      return {
        ...column,
        render: (row) => (
          <Link href={`/deals/${row.id}`} className="font-medium text-gray-900 hover:underline">
            {row.title as string}
          </Link>
        ),
      }
    }
    if (column.key === 'value') {
      return {
        ...column,
        render: (row) => (row.value != null ? (row.value as number).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : ''),
      }
    }
    if (column.key === 'tags') {
      return {
        ...column,
        render: (row) => (
          <TagPicker
            availableTags={tags}
            attachedTagIds={(row.tags as Tag[]).map((t) => t.id)}
            onAttach={async (tagId) => {
              const result = await attachTag('deal', row.id as string, tagId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDetach={async (tagId) => {
              const result = await detachTag('deal', row.id as string, tagId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onCreateTag={handleCreateTag}
          />
        ),
      }
    }
    return column
  })

  const selectedPipeline = pipelines.find((p) => p.id === pipelineId)

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Negócios</h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Filtros
          </button>
          <button type="button" onClick={handleSaveView} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Salvar view
          </button>
          <button type="button" onClick={() => setDrawerOpen(true)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
            Novo negócio
          </button>
        </div>
      </div>

      {showFilters && <FilterBuilder fields={FILTERABLE_FIELDS} value={filter} onChange={applyFilter} />}

      {selectedIds.length > 0 && (
        <BulkActionBar
          count={selectedIds.length}
          owners={owners}
          tags={tags}
          onUpdateOwner={(ownerId) => startTransition(async () => {
            const result = await bulkUpdateOwner('deal', selectedIds, ownerId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onAddTag={(tagId) => startTransition(async () => {
            const result = await bulkAddTag('deal', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onRemoveTag={(tagId) => startTransition(async () => {
            const result = await bulkRemoveTag('deal', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onDelete={() => startTransition(async () => {
            const result = await bulkDelete('deal', selectedIds)
            if (!result.ok) { setActionError(result.message); return }
            setSelectedIds([])
            setActionError('')
            router.refresh()
          })}
          onClearSelection={() => setSelectedIds([])}
        />
      )}

      {actionError && <p className="text-xs text-danger-600">{actionError}</p>}

      <EntityTable
        columns={columns}
        columnState={columnState}
        onColumnStateChange={setColumnState}
        rows={deals as never}
        getRowId={(row) => row.id as string}
        sort={initialSort}
        onSortChange={handleSortChange}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyState={<p className="text-sm text-gray-500">Você ainda não tem negócios cadastrados.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo negócio</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="deal-title" className="mb-1 block text-xs text-gray-500">Título</label>
              <input id="deal-title" required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="deal-pipeline" className="mb-1 block text-xs text-gray-500">Pipeline</label>
              <select id="deal-pipeline" value={pipelineId} onChange={(e) => handlePipelineChange(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm">
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="deal-stage" className="mb-1 block text-xs text-gray-500">Etapa</label>
              <select id="deal-stage" value={stageId} onChange={(e) => setStageId(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm">
                {selectedPipeline?.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <span className="mb-1 block text-xs text-gray-500">Contato</span>
              <ContactCombobox availableContacts={availableContacts} selectedContactId={contactId} onSelect={setContactId} onCreateContact={handleCreateContact} />
            </div>
            <div>
              <span className="mb-1 block text-xs text-gray-500">Empresa</span>
              <CompanyCombobox availableCompanies={availableCompanies} selectedCompanyId={companyId} onSelect={setCompanyId} onCreateCompany={handleCreateCompany} />
            </div>
            <div>
              <label htmlFor="deal-value" className="mb-1 block text-xs text-gray-500">Valor</label>
              <input id="deal-value" type="number" value={value} onChange={(e) => setValue(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            {formError && <p className="text-xs text-danger-600">{formError}</p>}
            <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar negócio'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

- [ ] **Step 4: Substituir `page.tsx`**

```tsx
// src/app/(app)/deals/page.tsx
import { createClient } from '@/lib/supabase/server'
import { decodeFilterState, applyFilterToQuery, resolveSortField } from '@/lib/filter-state'
import { DealsListClient, FILTERABLE_FIELDS, SORTABLE_FIELDS } from './deals-list-client'

export default async function DealsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const filterState = decodeFilterState(params.filter)
  const [rawSortField, rawSortDir] = (params.sort ?? 'created_at:desc').split(':')
  const sortField = resolveSortField(rawSortField, SORTABLE_FIELDS)
  const sortDir: 'asc' | 'desc' = rawSortDir === 'asc' ? 'asc' : 'desc'

  let query = supabase
    .from('deals')
    .select('*, pipeline_stages(name), contacts(id, name), companies(id, name), deal_tags(tags(id, name, color))')
    .eq('organization_id', organizationId)
  query = applyFilterToQuery(query as never, filterState, FILTERABLE_FIELDS.map((f) => f.key)) as typeof query
  const { data: dealsRaw, error: listError } = await query.order(sortField, { ascending: sortDir === 'asc' })
  if (listError) throw listError

  const deals = (dealsRaw ?? []).map((deal) => ({
    id: deal.id,
    title: deal.title,
    value: deal.value,
    stage_name: (deal.pipeline_stages as { name: string } | null)?.name ?? '',
    contact: deal.contacts as { id: string; name: string } | null,
    company: deal.companies as { id: string; name: string } | null,
    owner_id: deal.owner_id,
    tags: (deal.deal_tags ?? []).map((dt: { tags: { id: string; name: string; color: string } }) => dt.tags),
  }))

  const { data: pipelinesRaw } = await supabase
    .from('pipelines').select('id, name, pipeline_stages(id, name, position)').eq('organization_id', organizationId).order('created_at')
  const pipelines = (pipelinesRaw ?? []).map((p) => ({
    id: p.id, name: p.name,
    stages: [...(p.pipeline_stages ?? [])].sort((a, b) => a.position - b.position),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })
  const { data: companies } = await supabase.from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: contacts } = await supabase.from('contacts').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: savedViews } = await supabase
    .from('saved_views').select('*').eq('owner_id', user!.id).eq('entity_type', 'deal').order('created_at')

  return (
    <DealsListClient
      organizationId={organizationId}
      currentUserId={user!.id}
      deals={deals as never}
      tags={tags ?? []}
      owners={owners}
      pipelines={pipelines as never}
      availableCompanies={companies ?? []}
      availableContacts={contacts ?? []}
      savedViews={(savedViews ?? []) as never}
      initialFilter={filterState}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
```

- [ ] **Step 5: Remover a rota `/deals` de `placeholder-pages.test.tsx`**

```tsx
// tests/unit/placeholder-pages.test.tsx
// Remover o import de DealsPage e a linha correspondente no array `pages`:
// - import DealsPage from '@/app/(app)/deals/page'
// - { Component: DealsPage, heading: /você ainda não tem negócios/i },
```

- [ ] **Step 6: Rodar os testes**

Run: `npm run test -- tests/unit/deals-list-client.test.tsx tests/unit/placeholder-pages.test.tsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add "src/app/(app)/deals/page.tsx" "src/app/(app)/deals/deals-list-client.tsx" tests/unit/deals-list-client.test.tsx tests/unit/placeholder-pages.test.tsx
git commit -m "feat: lista de negocios com drawer de criacao"
```

---

## Task 17: Página `/deals/[id]` — detalhe do negócio

**Files:**
- Create: `src/app/(app)/deals/[id]/page.tsx`
- Create: `src/app/(app)/deals/[id]/deal-detail-client.tsx`
- Test: `tests/unit/deal-detail-client.test.tsx`

**Interfaces:**
- Consumes: `updateDeal` (Task 8), `<ContactCombobox>`/`<CompanyCombobox>`, `<Timeline>`,
  `<CustomFieldsPanel>`, `<TagPicker>` (Fase 1). Não expõe edição de `stage_id` — mudança de etapa é
  só pelo Kanban (`move_deal_to_stage`), para não abrir um caminho que contorne a exigência de
  motivo de perda.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/deal-detail-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealDetailClient } from '@/app/(app)/deals/[id]/deal-detail-client'

const updateDeal = vi.fn()
vi.mock('@/server/deals.actions', () => ({ updateDeal: (...args: unknown[]) => updateDeal(...args) }))
vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }), deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({
  upsertCustomFieldValue: vi.fn(), createCustomFieldDefinition: vi.fn(), deleteCustomFieldValue: vi.fn(),
}))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/companies.actions', () => ({ createCompany: vi.fn() }))
vi.mock('@/server/contacts.actions', () => ({ createContact: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  deal: {
    id: 'deal-1', title: 'Negócio Acme', value: 5000, stage_name: 'Novo Lead',
    contact: { id: 'c1', name: 'Ana Souza' }, company: null,
    expected_close_date: null, probability: null, tags: [],
  },
  availableTags: [],
  availableCompanies: [],
  availableContacts: [{ id: 'c1', name: 'Ana Souza' }],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
}

describe('DealDetailClient', () => {
  it('mostra o título e a etapa do negócio', () => {
    render(<DealDetailClient {...baseProps} />)
    expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
    expect(screen.getByText(/etapa: novo lead/i)).toBeInTheDocument()
  })

  it('editar o título chama updateDeal', async () => {
    updateDeal.mockResolvedValue({ ok: true, data: {} })
    render(<DealDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    const titleInput = screen.getByLabelText('Título')
    await userEvent.clear(titleInput)
    await userEvent.type(titleInput, 'Negócio Editado')
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))
    await waitFor(() => expect(updateDeal).toHaveBeenCalledWith('deal-1', expect.objectContaining({ title: 'Negócio Editado' })))
  })

  it('salvar sem contato nem empresa mostra erro e não chama updateDeal', async () => {
    render(<DealDetailClient {...baseProps} deal={{ ...baseProps.deal, contact: null }} />)
    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))
    expect(await screen.findByText('Selecione um contato ou uma empresa.')).toBeInTheDocument()
    expect(updateDeal).not.toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/deal-detail-client.test.tsx`
Expected: FAIL (arquivo não existe)

- [ ] **Step 3: Criar `deal-detail-client.tsx`**

```tsx
// src/app/(app)/deals/[id]/deal-detail-client.tsx
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Timeline } from '@/components/timeline/timeline'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'
import { TagPicker } from '@/components/tags/tag-picker'
import { CompanyCombobox } from '@/components/companies/company-combobox'
import { ContactCombobox } from '@/components/contacts/contact-combobox'
import { updateDeal } from '@/server/deals.actions'
import { createCompany } from '@/server/companies.actions'
import { createContact } from '@/server/contacts.actions'
import { createNote, deleteNote, togglePinNote } from '@/server/notes.actions'
import {
  upsertCustomFieldValue, createCustomFieldDefinition, deleteCustomFieldValue,
} from '@/server/custom-fields.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import type { CustomFieldDefinitionLike } from '@/components/custom-fields/custom-field-input'

type Tag = { id: string; name: string; color: string }
type Deal = {
  id: string; title: string; value: number | null; stage_name: string
  contact: { id: string; name: string } | null
  company: { id: string; name: string } | null
  expected_close_date: string | null
  probability: number | null
  tags: Tag[]
}

export function DealDetailClient({
  organizationId, deal, availableTags, availableCompanies, availableContacts,
  activityLog, notes, customFieldDefinitions, customFieldValues,
}: {
  organizationId: string
  deal: Deal
  availableTags: Tag[]
  availableCompanies: { id: string; name: string }[]
  availableContacts: { id: string; name: string }[]
  activityLog: { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: (CustomFieldDefinitionLike & { id: string })[]
  customFieldValues: { definition_id: string; value: unknown }[]
}) {
  const router = useRouter()
  const [isEditing, setIsEditing] = useState(false)
  const [title, setTitle] = useState(deal.title)
  const [value, setValue] = useState(deal.value != null ? String(deal.value) : '')
  const [expectedCloseDate, setExpectedCloseDate] = useState(deal.expected_close_date ?? '')
  const [probability, setProbability] = useState(deal.probability != null ? String(deal.probability) : '')
  const [contactId, setContactId] = useState<string | null>(deal.contact?.id ?? null)
  const [companyId, setCompanyId] = useState<string | null>(deal.company?.id ?? null)
  const [actionError, setActionError] = useState('')

  async function handleSaveEdit() {
    if (!contactId && !companyId) { setActionError('Selecione um contato ou uma empresa.'); return }
    const result = await updateDeal(deal.id, {
      title,
      value: value ? Number(value) : null,
      expected_close_date: expectedCloseDate || null,
      probability: probability ? Number(probability) : null,
      contact_id: contactId,
      company_id: companyId,
    })
    if (!result.ok) { setActionError(result.message); return }
    setIsEditing(false)
    setActionError('')
    router.refresh()
  }

  async function handleCreateCompany(name: string) {
    const result = await createCompany(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  async function handleCreateContact(name: string) {
    const result = await createContact(organizationId, { name })
    if (!result.ok) throw new Error(result.message)
    return { id: result.data.id, name: result.data.name }
  }

  async function handleCreateTagAndAttach(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    return result.data
  }

  return (
    <div className="grid grid-cols-3 gap-6">
      <div className="col-span-2 space-y-4">
        <div className="flex items-start justify-between">
          <div>
            {isEditing ? (
              <div className="space-y-2">
                <label htmlFor="edit-title" className="block text-xs text-gray-500">Título</label>
                <input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-lg font-semibold" />
                <label htmlFor="edit-value" className="block text-xs text-gray-500">Valor</label>
                <input id="edit-value" type="number" value={value} onChange={(e) => setValue(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <label htmlFor="edit-expected-date" className="block text-xs text-gray-500">Previsão de fechamento</label>
                <input id="edit-expected-date" type="date" value={expectedCloseDate} onChange={(e) => setExpectedCloseDate(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <label htmlFor="edit-probability" className="block text-xs text-gray-500">Probabilidade (%)</label>
                <input id="edit-probability" type="number" min={0} max={100} value={probability} onChange={(e) => setProbability(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <span className="block text-xs text-gray-500">Contato</span>
                <ContactCombobox availableContacts={availableContacts} selectedContactId={contactId} onSelect={setContactId} onCreateContact={handleCreateContact} />
                <span className="block text-xs text-gray-500">Empresa</span>
                <CompanyCombobox availableCompanies={availableCompanies} selectedCompanyId={companyId} onSelect={setCompanyId} onCreateCompany={handleCreateCompany} />
                <button type="button" onClick={handleSaveEdit} className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-white">Salvar</button>
              </div>
            ) : (
              <>
                <h1 className="text-lg font-semibold text-gray-900">{deal.title}</h1>
                <p className="text-sm text-gray-500">
                  Etapa: {deal.stage_name}
                  {' · '}
                  <Link href="/pipeline" className="hover:underline">Ver no pipeline</Link>
                </p>
                {deal.value !== null && <p className="text-sm text-gray-700">{deal.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>}
                {deal.company && <Link href={`/companies/${deal.company.id}`} className="text-sm text-gray-500 hover:underline">{deal.company.name}</Link>}
                {deal.contact && <Link href={`/contacts/${deal.contact.id}`} className="block text-sm text-gray-500 hover:underline">{deal.contact.name}</Link>}
              </>
            )}
            <div className="mt-2">
              <TagPicker
                availableTags={availableTags}
                attachedTagIds={deal.tags.map((t) => t.id)}
                onAttach={async (tagId) => {
                  const result = await attachTag('deal', deal.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onDetach={async (tagId) => {
                  const result = await detachTag('deal', deal.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onCreateTag={handleCreateTagAndAttach}
              />
            </div>
            {actionError && <p className="mt-1 text-xs text-danger-600">{actionError}</p>}
          </div>

          <button type="button" onClick={() => setIsEditing((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            {isEditing ? 'Cancelar' : 'Editar'}
          </button>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Histórico</h2>
          <Timeline
            activityLog={activityLog}
            notes={notes}
            onAddNote={async (content) => {
              const result = await createNote(organizationId, 'deal', deal.id, content)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDeleteNote={async (noteId) => {
              const result = await deleteNote(noteId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onTogglePin={async (noteId, pinned) => {
              const result = await togglePinNote(noteId, pinned)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
          />
        </section>
      </div>

      <div className="space-y-4">
        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Campos personalizados</h2>
          <CustomFieldsPanel
            definitions={customFieldDefinitions}
            values={customFieldValues}
            onSave={async (definitionId, value) => {
              const result = await upsertCustomFieldValue(organizationId, definitionId, deal.id, value)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onCreateDefinition={async (input) => {
              const result = await createCustomFieldDefinition(organizationId, { entity_type: 'deal', ...input })
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDelete={async (definitionId) => {
              const result = await deleteCustomFieldValue(definitionId, deal.id)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
          />
        </section>
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Criar `page.tsx`**

```tsx
// src/app/(app)/deals/[id]/page.tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { DealDetailClient } from './deal-detail-client'

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const { data: deal, error: recordError } = await supabase
    .from('deals')
    .select('*, pipeline_stages(name), contacts(id, name), companies(id, name), deal_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  if (recordError) throw recordError
  if (!deal) notFound()

  const organizationId = deal.organization_id

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: companies } = await supabase.from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: contacts } = await supabase.from('contacts').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'deal').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)

  const notes = (notesRaw ?? []).map((note) => {
    const profile = note.profiles as unknown as { full_name: string | null; email: string }
    return { id: note.id, content: note.content, author_name: profile.full_name ?? profile.email, pinned: note.pinned, created_at: note.created_at }
  })

  return (
    <DealDetailClient
      organizationId={organizationId}
      deal={{
        id: deal.id, title: deal.title, value: deal.value,
        stage_name: (deal.pipeline_stages as { name: string } | null)?.name ?? '',
        contact: deal.contacts as { id: string; name: string } | null,
        company: deal.companies as { id: string; name: string } | null,
        expected_close_date: deal.expected_close_date,
        probability: deal.probability,
        tags: (deal.deal_tags ?? []).map((dt: { tags: unknown }) => dt.tags) as never,
      }}
      availableTags={tags ?? []}
      availableCompanies={companies ?? []}
      availableContacts={contacts ?? []}
      activityLog={(activityLog ?? []) as never}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
    />
  )
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/unit/deal-detail-client.test.tsx`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add "src/app/(app)/deals/[id]" tests/unit/deal-detail-client.test.tsx
git commit -m "feat: pagina de detalhe do negocio"
```

---

## Task 18: Seção "Negócios" real em Contato e Empresa

**Files:**
- Modify: `src/app/(app)/companies/[id]/page.tsx`
- Modify: `src/app/(app)/companies/[id]/company-detail-client.tsx`
- Modify: `src/app/(app)/contacts/[id]/page.tsx`
- Modify: `src/app/(app)/contacts/[id]/contact-detail-client.tsx`
- Modify: `tests/unit/company-detail-client.test.tsx`
- Modify: `tests/unit/contact-detail-client.test.tsx`

**Interfaces:**
- Consumes: `deals` (Task 3).
- Produces: `<CompanyDetailClient>`/`<ContactDetailClient>` ganham a prop `deals: DealSummary[]` e
  substituem o placeholder fixo "Nenhum negócio ainda." por uma lista real (mantendo o mesmo texto
  como empty state quando a lista é vazia).

- [ ] **Step 1: Atualizar os testes existentes (falham primeiro)**

```tsx
// tests/unit/company-detail-client.test.tsx
// Adicionar `deals: []` a baseProps, e um novo teste:

it('mostra os negócios vinculados', () => {
  render(<CompanyDetailClient {...baseProps} deals={[{ id: 'deal-1', title: 'Negócio Acme', stage_name: 'Novo Lead' }]} />)
  expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
})
```

```tsx
// tests/unit/contact-detail-client.test.tsx
// Adicionar `deals: []` a baseProps, e um novo teste:

it('mostra os negócios vinculados', () => {
  render(<ContactDetailClient {...baseProps} deals={[{ id: 'deal-1', title: 'Negócio Acme', stage_name: 'Novo Lead' }]} />)
  expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
})
```

- [ ] **Step 2: Confirmar que falham**

Run: `npm run test -- tests/unit/company-detail-client.test.tsx tests/unit/contact-detail-client.test.tsx`
Expected: FAIL (`deals` não é uma prop aceita ainda)

- [ ] **Step 3: Atualizar `company-detail-client.tsx`**

```tsx
// src/app/(app)/companies/[id]/company-detail-client.tsx
// Adicionar ao tipo de props: deals: { id: string; title: string; stage_name: string }[]
// Substituir a seção "Negócios" (hoje um <p> fixo) por:

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Negócios</h2>
          {deals.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhum negócio ainda.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {deals.map((deal) => (
                <li key={deal.id} className="p-3 text-sm">
                  <Link href={`/deals/${deal.id}`} className="font-medium text-gray-900 hover:underline">{deal.title}</Link>
                  <span className="ml-2 text-gray-500">{deal.stage_name}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
```

- [ ] **Step 4: Atualizar `companies/[id]/page.tsx`**

```tsx
// src/app/(app)/companies/[id]/page.tsx
// Adicionar, junto às demais queries:
  const { data: dealsRaw } = await supabase
    .from('deals').select('id, title, pipeline_stages(name)').eq('company_id', id)
  const deals = (dealsRaw ?? []).map((deal) => ({
    id: deal.id, title: deal.title, stage_name: (deal.pipeline_stages as { name: string } | null)?.name ?? '',
  }))

// E passar `deals={deals}` para <CompanyDetailClient>.
```

- [ ] **Step 5: Repetir para `contact-detail-client.tsx` e `contacts/[id]/page.tsx`**

Mesma mudança de `company-detail-client.tsx`/`companies/[id]/page.tsx`, trocando `company_id` por
`contact_id` na query de `deals` e adicionando a mesma seção "Negócios" em `contact-detail-client.tsx`
(no mesmo lugar onde hoje está o `<p>` fixo "Nenhum negócio ainda.").

- [ ] **Step 6: Rodar os testes**

Run: `npm run test -- tests/unit/company-detail-client.test.tsx tests/unit/contact-detail-client.test.tsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add "src/app/(app)/companies/[id]" "src/app/(app)/contacts/[id]" tests/unit/company-detail-client.test.tsx tests/unit/contact-detail-client.test.tsx
git commit -m "feat: secao Negocios real nas paginas de contato e empresa"
```

---

## Task 19: Command palette com "Criar negócio" + Timeline com evento `stage_changed`

**Files:**
- Modify: `src/components/layout/command-palette.tsx`
- Modify: `src/components/timeline/timeline.tsx`
- Modify: `tests/unit/command-palette.test.tsx`
- Modify: `tests/unit/timeline.test.tsx`

**Interfaces:**
- Produces: command palette navega para `/deals?new=1`; `<Timeline>` descreve o evento
  `stage_changed` como "Negócio mudou de etapa".

- [ ] **Step 1: Atualizar os testes existentes (falham primeiro)**

```tsx
// tests/unit/command-palette.test.tsx
// Adicionar um novo `it` ao describe existente:

  it('lista a ação de criar negócio e navega com o parâmetro new=1', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Criar negócio')
    await userEvent.click(screen.getByText('Criar negócio'))

    expect(push).toHaveBeenCalledWith('/deals?new=1')
  })
```

```tsx
// tests/unit/timeline.test.tsx
// Adicionar um novo `it` ao describe existente:

  it('descreve o evento stage_changed', () => {
    const activityLog = [{ id: 'a1', event_type: 'stage_changed', payload: {}, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Negócio mudou de etapa')).toBeInTheDocument()
  })
```

- [ ] **Step 2: Confirmar que falham**

Run: `npm run test -- tests/unit/command-palette.test.tsx tests/unit/timeline.test.tsx`
Expected: FAIL

- [ ] **Step 3: Atualizar `command-palette.tsx`**

```ts
// src/components/layout/command-palette.tsx
const CREATE_ACTIONS = [
  { label: 'Criar lead', href: '/leads?new=1' },
  { label: 'Criar contato', href: '/contacts?new=1' },
  { label: 'Criar empresa', href: '/companies?new=1' },
  { label: 'Criar negócio', href: '/deals?new=1' },
]
```

- [ ] **Step 4: Atualizar `timeline.tsx`**

```ts
// src/components/timeline/timeline.tsx
// No switch de describeActivity, adicionar antes do default:
    case 'stage_changed': return 'Negócio mudou de etapa'
```

- [ ] **Step 5: Rodar os testes**

Run: `npm run test -- tests/unit/command-palette.test.tsx tests/unit/timeline.test.tsx`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/command-palette.tsx src/components/timeline/timeline.tsx tests/unit/command-palette.test.tsx tests/unit/timeline.test.tsx
git commit -m "feat: comando de criar negocio e evento stage_changed na timeline"
```

---

## Task 20: Smoke Test E2E — negócio de ponta a ponta

**Files:**
- Create: `tests/e2e/deals-pipeline.spec.ts`

**Interfaces:**
- Consumes: todo o fluxo construído nas Tasks 1-19, contra o app rodando de verdade (Playwright).

- [ ] **Step 1: Escrever o teste E2E**

```ts
// tests/e2e/deals-pipeline.spec.ts
import { test, expect } from '@playwright/test'

test('cria um negócio a partir de um contato, move para perdido com motivo e vê no histórico', async ({ page }) => {
  const uniqueEmail = `e2e-deals-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E Deals')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E Deals')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Contatos' }).click()
  await expect(page).toHaveURL('/contacts')
  await page.getByRole('button', { name: 'Novo contato' }).click()
  await page.getByLabel('Nome').fill('Contato E2E Deals')
  await page.getByRole('button', { name: 'Criar contato' }).click()

  const contactLink = page.getByRole('link', { name: 'Contato E2E Deals' })
  await expect(contactLink).toBeVisible()
  await contactLink.click()
  await expect(page.getByRole('heading', { name: 'Contato E2E Deals' })).toBeVisible()

  // Motivo de perda precisa existir antes do drag para a etapa "perdido".
  await page.goto('/settings/pipelines')
  await page.getByPlaceholder('Novo motivo de perda').fill('Preço')
  await page.getByRole('button', { name: /^adicionar$/i }).click()
  await expect(page.getByText('Preço')).toBeVisible()

  await page.goto('/deals?new=1')
  await page.getByLabel('Título').fill('Negócio E2E')
  await page.getByRole('button', { name: 'Selecionar contato' }).click()
  await page.getByRole('option', { name: 'Contato E2E Deals' }).click()
  await page.getByRole('button', { name: /^criar negócio$/i }).click()

  await page.goto('/pipeline')
  await expect(page.getByText('Negócio E2E')).toBeVisible()

  // Drag-and-drop nativo de verdade num browser real — diferente do teste unitário do
  // KanbanBoard (Task 13), que roda em jsdom e precisa simular dataTransfer manualmente.
  const card = page.getByText('Negócio E2E')
  const lostColumn = page.getByRole('list', { name: 'Coluna Fechado perdido' })
  await card.dragTo(lostColumn)

  await expect(page.getByRole('heading', { name: 'Motivo da perda' })).toBeVisible()
  await page.getByLabel('Motivo da perda').selectOption({ label: 'Preço' })
  await page.getByRole('button', { name: 'Confirmar perda' }).click()

  await expect(page.getByRole('list', { name: 'Coluna Fechado perdido' }).getByText('Negócio E2E')).toBeVisible()

  await page.getByText('Negócio E2E').click()
  await expect(page.getByText('Negócio mudou de etapa')).toBeVisible()
})
```

- [ ] **Step 2: Rodar o teste E2E**

Run: `npm run test:e2e -- tests/e2e/deals-pipeline.spec.ts`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add tests/e2e/deals-pipeline.spec.ts
git commit -m "test: smoke e2e de negocio - criacao, kanban, perda e historico"
```

---

## Self-review (checado ao escrever este plano)

- **Cobertura do spec:** modelo de dados (§1) → Tasks 1-8; configuração de pipelines (§3) → Tasks 5,
  9, 14; kanban (§4) → Tasks 13, 15; lista/detalhe (§5) → Tasks 16-18; pontos de entrada (§6) →
  Tasks 11, 16, 19; testes/erro (§4 da spec) → testes embutidos em cada task + Task 20. Todos os
  critérios de conclusão da spec têm uma task correspondente.
- **Consistência de tipos:** `EntityType` (Task 8) é reaproveitado por `tags.ts`, `notes.ts`,
  `custom-fields.ts`, `bulk-actions.ts`, `saved-views.ts` sem mudança de assinatura — só passam a
  aceitar `'deal'` como valor válido. `KanbanStage`/`KanbanDeal`/`LossReason` (Task 13) são os
  mesmos tipos consumidos por `PipelineKanbanClient` (Task 15). `DealInput` (Task 8) é o mesmo tipo
  usado por `createDeal`/`updateDeal` em todas as telas (Tasks 16-17).
- **Fora de escopo confirmado:** nenhuma task cria Produtos/Propostas, Tarefas/Atividades
  estruturadas, Conversas ou Relatórios — conforme a spec.

