# Fase 1 — Núcleo CRM (Leads, Contatos, Empresas) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir os módulos de Leads, Contatos e Empresas — com tags, custom fields, listas
poderosas (filtro/ordenação/views salvas), página 360º com timeline, conversão Lead→Contato e bulk
actions — sobre o alicerce multi-tenant da Fase 0.

**Architecture:** Todas as tabelas novas seguem RLS direta (select/insert/update/delete por
`organization_id`), o mesmo padrão já usado por `pipelines`/`pipeline_stages` na Fase 0 — sem RPC
para CRUD simples, porque nenhuma dessas entidades tem risco de escalação de privilégio entre
usuários da mesma organização (diferente de `organizations`/`invitations`, que continuam exigindo
RPC). A única RPC nova é `convert_lead_to_contact` (transação genuína entre duas tabelas). O
`activity_log` é populado por triggers `AFTER INSERT/UPDATE` nas tabelas de entidade e nas tabelas
de junção de tags — nunca escrito diretamente pelo client — para que qualquer caminho de escrita
(direto, bulk, futuro) grave histórico automaticamente sem cada Server Action precisar lembrar de
fazer isso.

**Tech Stack:** Next.js 15 App Router + TypeScript + Tailwind v4 + shadcn/ui (Radix) + Supabase
(Postgres/RLS/Auth) — mesma stack da Fase 0, sem adições.

**Spec:** `docs/superpowers/specs/2026-08-30-fase1-nucleo-crm-design.md` (e o documento fonte
`docs/PROMPT_MESTRE.md`, seções 6, 7, 8, 9, 10, 11, 22, 23, 30, 33, 34, 72, 73).

## Global Constraints

- Server Actions retornam `ActionResult<T>` (`{ ok: true, data } | { ok: false, message }`) — nunca
  `throw`. Ver `src/server/action-result.ts`.
- Qualquer arquivo com `'use server'` inline não pode misturar outras exportações se for importado
  por um Client Component — usar o padrão `nome.ts` (funções puras `algoWithClient(supabase, ...)`)
  + `nome.actions.ts` (`'use server'` como diretiva de arquivo, só exporta as actions).
- Toda tabela nova carrega `organization_id` e RLS habilitada; nenhuma tabela fica sem policy de
  select AND sem policy de insert/update/delete explícita (mesmo que a policy negue tudo).
- Todo teste de isolamento multi-tenant usa dois usuários reais em duas organizações reais (nunca
  mocks), seguindo `tests/integration/rls-isolation.test.ts` da Fase 0. Dois clientes Supabase reais
  no mesmo arquivo de teste precisam de
  `{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }` para não
  colidir via `localStorage` do jsdom.
- Migrations em `supabase/migrations/`, nomeadas `YYYYMMDDHHMMSS_descricao.sql` com timestamp maior
  que a última existente (`20260830013006_fix_accept_invitation_email_check.sql`).
- Componentes shadcn/ui já instalados (Radix): `button`, `input`, `select`, `dialog`, `avatar`,
  `dropdown-menu`, `popover`, `command`, `textarea`, `input-group`. Instalar novos via
  `npx shadcn@latest add <nome> --base radix` quando necessário (ex.: `checkbox`, `table`,
  `tooltip`, `badge`) — nunca aceitar o default "base-nova".
- Tokens de design em `src/app/globals.css` (`@theme inline`) — não introduzir cor/espaçamento
  ad-hoc.
- Rodar `npx supabase db reset` antes de testes de integração que dependam de estado limpo do
  banco (mesma nota do README da Fase 0).

---

## Task 1: Tabela `companies` + RLS + teste de isolamento

**Files:**
- Create: `supabase/migrations/20260830140000_companies.sql`
- Test: `tests/integration/companies.test.ts`

**Interfaces:**
- Produces: tabela `companies (id, organization_id, name, domain, segment, size, phone, address,
  city, state, country, owner_id, description, created_at, updated_at)`.

- [ ] **Step 1: Escrever o teste de isolamento (falha primeiro)**

```ts
// tests/integration/companies.test.ts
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

describe('isolamento de companies entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let companyAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`comp-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`comp-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`comp-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`comp-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Empresa A Org', org_slug: `comp-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', {
      org_name: 'Empresa B Org', org_slug: `comp-b-org-${suffix}`,
    })

    const { data: company, error: errCompany } = await clientA
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Acme Ltda' })
      .select()
      .single()
    if (errCompany) throw errCompany
    companyAId = company.id
  })

  it('usuário A vê a empresa que criou', async () => {
    const { data } = await clientA.from('companies').select('*').eq('id', companyAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê a empresa da organização A', async () => {
    const { data } = await clientB.from('companies').select('*').eq('id', companyAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar a empresa da organização A', async () => {
    const { data } = await clientB
      .from('companies')
      .update({ name: 'Hackeado' })
      .eq('id', companyAId)
      .select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir empresa na organização A', async () => {
    const { error } = await clientB
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Empresa Falsa' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir a empresa da organização A', async () => {
    await clientB.from('companies').delete().eq('id', companyAId)
    const { data } = await clientA.from('companies').select('*').eq('id', companyAId)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/companies.test.ts`
Expected: FAIL (tabela `companies` não existe)

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140000_companies.sql
create table companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  domain text,
  segment text,
  size text,
  phone text,
  address text,
  city text,
  state text,
  country text,
  owner_id uuid references profiles(id),
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index companies_organization_id_idx on companies (organization_id);

alter table companies enable row level security;

create policy "companies_select_org" on companies
  for select using (organization_id in (select public.user_organization_ids()));

create policy "companies_insert_org" on companies
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "companies_update_org" on companies
  for update using (organization_id in (select public.user_organization_ids()));

create policy "companies_delete_org" on companies
  for delete using (organization_id in (select public.user_organization_ids()));
```

- [ ] **Step 4: Aplicar a migration e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/companies.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos TypeScript atualizados**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140000_companies.sql tests/integration/companies.test.ts src/types/database.types.ts
git commit -m "feat: tabela companies com RLS direta por organizacao"
```

---

## Task 2: Tabela `leads` + RLS + teste de isolamento

**Files:**
- Create: `supabase/migrations/20260830140100_leads.sql`
- Test: `tests/integration/leads.test.ts`

**Interfaces:**
- Consumes: `companies` (Task 1) para `company_id`.
- Produces: tabela `leads (id, organization_id, name, phone, email, company_id, position, city,
  state, country, source, campaign, owner_id, status, temperature, description, created_at,
  updated_at, converted_at, converted_contact_id)`. `converted_contact_id` é `uuid` solto nesta
  task (sem FK ainda — `contacts` não existe até a Task 3, que adiciona a constraint via
  `alter table`).

- [ ] **Step 1: Escrever o teste de isolamento (falha primeiro)**

```ts
// tests/integration/leads.test.ts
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

describe('isolamento de leads entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`lead-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`lead-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`lead-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`lead-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Lead A Org', org_slug: `lead-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', {
      org_name: 'Lead B Org', org_slug: `lead-b-org-${suffix}`,
    })

    const { data: lead, error: errLead } = await clientA
      .from('leads')
      .insert({ organization_id: orgAId, name: 'Maria Souza' })
      .select()
      .single()
    if (errLead) throw errLead
    leadAId = lead.id
  })

  it('valores padrão de status e temperatura são aplicados', async () => {
    const { data } = await clientA.from('leads').select('status, temperature').eq('id', leadAId).single()
    expect(data?.status).toBe('novo')
    expect(data?.temperature).toBe('morno')
  })

  it('usuário B não vê o lead da organização A', async () => {
    const { data } = await clientB.from('leads').select('*').eq('id', leadAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o lead da organização A', async () => {
    const { data } = await clientB.from('leads').update({ name: 'Hackeado' }).eq('id', leadAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir lead na organização A', async () => {
    const { error } = await clientB.from('leads').insert({ organization_id: orgAId, name: 'Lead Falso' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir o lead da organização A', async () => {
    await clientB.from('leads').delete().eq('id', leadAId)
    const { data } = await clientA.from('leads').select('*').eq('id', leadAId)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/leads.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140100_leads.sql
create type lead_status as enum ('novo', 'contatado', 'qualificado', 'convertido', 'descartado');
create type lead_temperature as enum ('frio', 'morno', 'quente');

create table leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  company_id uuid references companies(id) on delete set null,
  position text,
  city text,
  state text,
  country text,
  source text,
  campaign text,
  owner_id uuid references profiles(id),
  status lead_status not null default 'novo',
  temperature lead_temperature not null default 'morno',
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  converted_at timestamptz,
  converted_contact_id uuid
);

create index leads_organization_id_idx on leads (organization_id);
create index leads_company_id_idx on leads (company_id);

alter table leads enable row level security;

create policy "leads_select_org" on leads
  for select using (organization_id in (select public.user_organization_ids()));

create policy "leads_insert_org" on leads
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "leads_update_org" on leads
  for update using (organization_id in (select public.user_organization_ids()));

create policy "leads_delete_org" on leads
  for delete using (organization_id in (select public.user_organization_ids()));
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/leads.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140100_leads.sql tests/integration/leads.test.ts src/types/database.types.ts
git commit -m "feat: tabela leads com RLS direta por organizacao"
```

---

## Task 3: Tabela `contacts` + FK de volta para `leads` + RLS + teste de isolamento

**Files:**
- Create: `supabase/migrations/20260830140200_contacts.sql`
- Test: `tests/integration/contacts.test.ts`

**Interfaces:**
- Consumes: `companies` (Task 1), `leads` (Task 2).
- Produces: tabela `contacts (id, organization_id, name, avatar_url, email, phone, whatsapp,
  position, company_id, birthday, city, state, country, owner_id, source, description,
  converted_from_lead_id, created_at, updated_at)`. Adiciona a FK `leads.converted_contact_id →
  contacts.id` que a Task 2 deixou pendente.

- [ ] **Step 1: Escrever o teste de isolamento (falha primeiro)**

```ts
// tests/integration/contacts.test.ts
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

describe('isolamento de contacts entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let contactAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`contact-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`contact-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`contact-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`contact-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Contact A Org', org_slug: `contact-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', {
      org_name: 'Contact B Org', org_slug: `contact-b-org-${suffix}`,
    })

    const { data: contact, error: errContact } = await clientA
      .from('contacts')
      .insert({ organization_id: orgAId, name: 'João Lima' })
      .select()
      .single()
    if (errContact) throw errContact
    contactAId = contact.id
  })

  it('usuário B não vê o contato da organização A', async () => {
    const { data } = await clientB.from('contacts').select('*').eq('id', contactAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o contato da organização A', async () => {
    const { data } = await clientB.from('contacts').update({ name: 'Hackeado' }).eq('id', contactAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir contato na organização A', async () => {
    const { error } = await clientB
      .from('contacts')
      .insert({ organization_id: orgAId, name: 'Contato Falso' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir o contato da organização A', async () => {
    await clientB.from('contacts').delete().eq('id', contactAId)
    const { data } = await clientA.from('contacts').select('*').eq('id', contactAId)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/contacts.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140200_contacts.sql
create table contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  avatar_url text,
  email text,
  phone text,
  whatsapp text,
  position text,
  company_id uuid references companies(id) on delete set null,
  birthday date,
  city text,
  state text,
  country text,
  owner_id uuid references profiles(id),
  source text,
  description text,
  converted_from_lead_id uuid references leads(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index contacts_organization_id_idx on contacts (organization_id);
create index contacts_company_id_idx on contacts (company_id);

alter table leads add constraint leads_converted_contact_id_fkey
  foreign key (converted_contact_id) references contacts(id) on delete set null;

alter table contacts enable row level security;

create policy "contacts_select_org" on contacts
  for select using (organization_id in (select public.user_organization_ids()));

create policy "contacts_insert_org" on contacts
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "contacts_update_org" on contacts
  for update using (organization_id in (select public.user_organization_ids()));

create policy "contacts_delete_org" on contacts
  for delete using (organization_id in (select public.user_organization_ids()));
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/contacts.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140200_contacts.sql tests/integration/contacts.test.ts src/types/database.types.ts
git commit -m "feat: tabela contacts com RLS direta e FK de conversao com leads"
```

---

## Task 4: Tags + tabelas de junção (lead/contact/company) + RLS + teste

**Files:**
- Create: `supabase/migrations/20260830140300_tags.sql`
- Test: `tests/integration/tags.test.ts`

**Interfaces:**
- Consumes: `leads` (Task 2), `contacts` (Task 3), `companies` (Task 1).
- Produces: `tags (id, organization_id, name, color, created_at)` + `lead_tags (lead_id, tag_id)` +
  `contact_tags (contact_id, tag_id)` + `company_tags (company_id, tag_id)`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/tags.test.ts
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

describe('tags e isolamento entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string
  let tagAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tag-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`tag-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`tag-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`tag-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Tag A Org', org_slug: `tag-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Tag B Org', org_slug: `tag-b-org-${suffix}` })

    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Tag' }).select().single()
    leadAId = lead!.id

    const { data: tag, error: errTag } = await clientA
      .from('tags')
      .insert({ organization_id: orgAId, name: 'Quente', color: '#b45309' })
      .select()
      .single()
    if (errTag) throw errTag
    tagAId = tag.id
  })

  it('anexar tag a um lead cria a linha de junção', async () => {
    const { error } = await clientA.from('lead_tags').insert({ lead_id: leadAId, tag_id: tagAId })
    expect(error).toBeNull()
    const { data } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId)
    expect(data).toHaveLength(1)
  })

  it('nome de tag é único por organização', async () => {
    const { error } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Quente' })
    expect(error).not.toBeNull()
  })

  it('usuário B não vê tags da organização A', async () => {
    const { data } = await clientB.from('tags').select('*').eq('id', tagAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue anexar tag ao lead da organização A (viola RLS do lead_tags)', async () => {
    const { error } = await clientB.from('lead_tags').insert({ lead_id: leadAId, tag_id: tagAId })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir a tag da organização A', async () => {
    await clientB.from('tags').delete().eq('id', tagAId)
    const { data } = await clientA.from('tags').select('*').eq('id', tagAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não consegue desanexar uma tag do lead da organização A', async () => {
    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Detach Test' }).select().single()
    await clientA.from('lead_tags').insert({ lead_id: leadAId, tag_id: tag!.id })

    await clientB.from('lead_tags').delete().eq('lead_id', leadAId).eq('tag_id', tag!.id)
    const { data } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag!.id)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/tags.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140300_tags.sql
create table tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  color text not null default '#0f766e',
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table lead_tags (
  lead_id uuid not null references leads(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (lead_id, tag_id)
);

create table contact_tags (
  contact_id uuid not null references contacts(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (contact_id, tag_id)
);

create table company_tags (
  company_id uuid not null references companies(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (company_id, tag_id)
);

alter table tags enable row level security;
alter table lead_tags enable row level security;
alter table contact_tags enable row level security;
alter table company_tags enable row level security;

create policy "tags_select_org" on tags
  for select using (organization_id in (select public.user_organization_ids()));
create policy "tags_insert_org" on tags
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "tags_update_org" on tags
  for update using (organization_id in (select public.user_organization_ids()));
create policy "tags_delete_org" on tags
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "lead_tags_select_org" on lead_tags
  for select using (lead_id in (select id from leads where organization_id in (select public.user_organization_ids())));
create policy "lead_tags_insert_org" on lead_tags
  for insert with check (lead_id in (select id from leads where organization_id in (select public.user_organization_ids())));
create policy "lead_tags_delete_org" on lead_tags
  for delete using (lead_id in (select id from leads where organization_id in (select public.user_organization_ids())));

create policy "contact_tags_select_org" on contact_tags
  for select using (contact_id in (select id from contacts where organization_id in (select public.user_organization_ids())));
create policy "contact_tags_insert_org" on contact_tags
  for insert with check (contact_id in (select id from contacts where organization_id in (select public.user_organization_ids())));
create policy "contact_tags_delete_org" on contact_tags
  for delete using (contact_id in (select id from contacts where organization_id in (select public.user_organization_ids())));

create policy "company_tags_select_org" on company_tags
  for select using (company_id in (select id from companies where organization_id in (select public.user_organization_ids())));
create policy "company_tags_insert_org" on company_tags
  for insert with check (company_id in (select id from companies where organization_id in (select public.user_organization_ids())));
create policy "company_tags_delete_org" on company_tags
  for delete using (company_id in (select id from companies where organization_id in (select public.user_organization_ids())));
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/tags.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140300_tags.sql tests/integration/tags.test.ts src/types/database.types.ts
git commit -m "feat: tags e tabelas de juncao para leads/contatos/empresas"
```

---

## Task 5: Custom Fields (definições + valores) com validação por tipo + RLS + teste

**Files:**
- Create: `supabase/migrations/20260830140400_custom_fields.sql`
- Test: `tests/integration/custom-fields.test.ts`

**Interfaces:**
- Produces: `custom_field_definitions (id, organization_id, entity_type, name, field_type, options,
  required, position, created_at)` + `custom_field_values (id, organization_id, definition_id,
  record_id, value, created_at, updated_at)`. Trigger `validate_custom_field_value` valida o `value`
  jsonb contra o `field_type` da definição antes de INSERT/UPDATE.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/custom-fields.test.ts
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

describe('custom fields: validação de tipo e isolamento', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string
  let numberDefId: string
  let selectDefId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`cf-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`cf-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`cf-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`cf-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'CF A Org', org_slug: `cf-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'CF B Org', org_slug: `cf-b-org-${suffix}` })

    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead CF' }).select().single()
    leadAId = lead!.id

    const { data: numberDef, error: errNumberDef } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgAId, entity_type: 'lead', name: 'Faturamento anual', field_type: 'number' })
      .select()
      .single()
    if (errNumberDef) throw errNumberDef
    numberDefId = numberDef.id

    const { data: selectDef, error: errSelectDef } = await clientA
      .from('custom_field_definitions')
      .insert({
        organization_id: orgAId, entity_type: 'lead', name: 'Porte', field_type: 'select',
        options: [{ value: 'pequeno', label: 'Pequeno' }, { value: 'grande', label: 'Grande' }],
      })
      .select()
      .single()
    if (errSelectDef) throw errSelectDef
    selectDefId = selectDef.id
  })

  it('aceita um valor number para campo do tipo number', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: numberDefId, record_id: leadAId, value: 50000 })
    expect(error).toBeNull()
  })

  it('rejeita um valor string para campo do tipo number', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: numberDefId, record_id: leadAId, value: 'não é número' })
    expect(error).not.toBeNull()
  })

  it('aceita um valor dentro das opções para campo select', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: selectDefId, record_id: leadAId, value: 'grande' })
    expect(error).toBeNull()
  })

  it('rejeita um valor fora das opções para campo select', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: selectDefId, record_id: leadAId, value: 'gigante' })
    expect(error).not.toBeNull()
  })

  it('usuário B não vê definições de custom field da organização A', async () => {
    const { data } = await clientB.from('custom_field_definitions').select('*').eq('id', numberDefId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue excluir a definição de custom field da organização A', async () => {
    await clientB.from('custom_field_definitions').delete().eq('id', numberDefId)
    const { data } = await clientA.from('custom_field_definitions').select('*').eq('id', numberDefId)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/custom-fields.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140400_custom_fields.sql
create type custom_field_entity as enum ('lead', 'contact', 'company');
create type custom_field_type as enum (
  'text', 'textarea', 'number', 'currency', 'date', 'datetime',
  'checkbox', 'select', 'multiselect', 'phone', 'email', 'url'
);

create table custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  entity_type custom_field_entity not null,
  name text not null,
  field_type custom_field_type not null,
  options jsonb,
  required boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table custom_field_values (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  definition_id uuid not null references custom_field_definitions(id) on delete cascade,
  record_id uuid not null,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (definition_id, record_id)
);

create index custom_field_definitions_org_entity_idx on custom_field_definitions (organization_id, entity_type);
create index custom_field_values_record_id_idx on custom_field_values (record_id);

create function public.validate_custom_field_value()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  def custom_field_definitions;
begin
  select * into def from custom_field_definitions where id = new.definition_id;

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

create trigger custom_field_values_validate
  before insert or update on custom_field_values
  for each row execute function public.validate_custom_field_value();

alter table custom_field_definitions enable row level security;
alter table custom_field_values enable row level security;

create policy "custom_field_definitions_select_org" on custom_field_definitions
  for select using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_definitions_insert_org" on custom_field_definitions
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "custom_field_definitions_update_org" on custom_field_definitions
  for update using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_definitions_delete_org" on custom_field_definitions
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "custom_field_values_select_org" on custom_field_values
  for select using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_values_insert_org" on custom_field_values
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "custom_field_values_update_org" on custom_field_values
  for update using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_values_delete_org" on custom_field_values
  for delete using (organization_id in (select public.user_organization_ids()));
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/custom-fields.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140400_custom_fields.sql tests/integration/custom-fields.test.ts src/types/database.types.ts
git commit -m "feat: custom fields com validacao de tipo por trigger"
```

---

## Task 6: Tabela `notes` + RLS + teste

**Files:**
- Create: `supabase/migrations/20260830140500_notes.sql`
- Test: `tests/integration/notes.test.ts`

**Interfaces:**
- Produces: `notes (id, organization_id, record_type, record_id, author_id, content, pinned,
  created_at, updated_at)`. Reusa o enum `custom_field_entity` (`lead`/`contact`/`company`) criado
  na Task 5 para `record_type` — mesmo conjunto de valores, sem necessidade de um enum duplicado.
  Trigger `validate_note_record_ownership` garante que `organization_id` bate com o dono real de
  `record_id` (mesmo princípio de defesa em profundidade da Task 5 para `custom_field_values`).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/notes.test.ts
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

describe('notes: CRUD e isolamento', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let leadAId: string
  let leadBId: string
  let noteAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`note-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`note-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`note-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`note-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Note A Org', org_slug: `note-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB } = await clientB.rpc('create_organization', { org_name: 'Note B Org', org_slug: `note-b-org-${suffix}` })
    orgBId = (orgB as { id: string }).id

    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Nota' }).select().single()
    leadAId = lead!.id

    const { data: leadB } = await clientB.from('leads').insert({ organization_id: orgBId, name: 'Lead Nota B' }).select().single()
    leadBId = leadB!.id

    const { data: authUser } = await clientA.auth.getUser()

    const { data: note, error: errNote } = await clientA
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadAId,
        author_id: authUser.user!.id, content: 'Ligou, disse que vai avaliar a proposta.',
      })
      .select()
      .single()
    if (errNote) throw errNote
    noteAId = note.id
  })

  it('nota é criada com pinned = false por padrão', async () => {
    const { data } = await clientA.from('notes').select('pinned').eq('id', noteAId).single()
    expect(data?.pinned).toBe(false)
  })

  it('usuário B não vê notas da organização A', async () => {
    const { data } = await clientB.from('notes').select('*').eq('id', noteAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar nota da organização A', async () => {
    const { data } = await clientB.from('notes').update({ content: 'Hackeado' }).eq('id', noteAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir nota na organização A', async () => {
    const { data: authUserB } = await clientB.auth.getUser()
    const { error } = await clientB
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadAId,
        author_id: authUserB.user!.id, content: 'Nota falsa',
      })
    expect(error).not.toBeNull()
  })

  it('usuário A não consegue inserir nota com organization_id próprio apontando para lead da organização B', async () => {
    const { data: authUserA } = await clientA.auth.getUser()
    const { error } = await clientA
      .from('notes')
      .insert({
        organization_id: orgAId, record_type: 'lead', record_id: leadBId,
        author_id: authUserA.user!.id, content: 'Tentativa de associação cruzada',
      })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir nota da organização A', async () => {
    await clientB.from('notes').delete().eq('id', noteAId)
    const { data } = await clientA.from('notes').select('*').eq('id', noteAId)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/notes.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140500_notes.sql
create table notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  record_type custom_field_entity not null,
  record_id uuid not null,
  author_id uuid not null references profiles(id),
  content text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notes_record_id_idx on notes (record_id);

alter table notes enable row level security;

create policy "notes_select_org" on notes
  for select using (organization_id in (select public.user_organization_ids()));
create policy "notes_insert_org" on notes
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "notes_update_org" on notes
  for update using (organization_id in (select public.user_organization_ids()));
create policy "notes_delete_org" on notes
  for delete using (organization_id in (select public.user_organization_ids()));

-- A RLS acima só garante que o organization_id fornecido pelo cliente pertence a uma organização
-- do usuário — não que esse organization_id realmente corresponde ao lead/contato/empresa apontado
-- por record_id. Sem essa checagem, um membro da organização A poderia inserir uma nota com
-- organization_id da própria organização mas record_id de um registro de outra organização (se
-- conhecesse o UUID), associando indevidamente as duas. Mesmo princípio já usado nas tabelas de
-- junção de tags (Task 4): derivar a validação da relação real, não confiar só na coluna fornecida
-- pelo cliente.
create function public.validate_note_record_ownership()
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
  end;

  if actual_org_id is distinct from new.organization_id then
    raise exception 'Registro relacionado não pertence a esta organização';
  end if;

  return new;
end;
$$;

create trigger notes_validate_record_ownership
  before insert or update on notes
  for each row execute function public.validate_note_record_ownership();
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/notes.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140500_notes.sql tests/integration/notes.test.ts src/types/database.types.ts
git commit -m "feat: tabela notes com RLS direta por organizacao"
```

---

## Task 7: `activity_log` + triggers automáticos (criação, mudanças, tags) + RLS + teste

**Files:**
- Create: `supabase/migrations/20260830140600_activity_log.sql`
- Test: `tests/integration/activity-log.test.ts`

**Interfaces:**
- Produces: `activity_log (id, organization_id, record_type, record_id, event_type, payload,
  created_at)` — só com policy de `select` (nenhuma de insert/update/delete para
  `authenticated`/`anon`: só as funções de trigger, rodando como `security definer`, escrevem
  aqui). Triggers em `leads`, `contacts`, `companies` (criado/responsável alterado; `leads` também
  status/convertido) e em `lead_tags`/`contact_tags`/`company_tags` (tag adicionada/removida).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/activity-log.test.ts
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

describe('activity_log: eventos automáticos e isolamento', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string
  let tagAId: string
  let ownerId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const userA = await createConfirmedUser(`log-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`log-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`log-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`log-b-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = userA.id

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Log A Org', org_slug: `log-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Log B Org', org_slug: `log-b-org-${suffix}` })

    const { data: tag } = await clientA
      .from('tags')
      .insert({ organization_id: orgAId, name: 'VIP' })
      .select()
      .single()
    tagAId = tag!.id

    const { data: lead } = await clientA
      .from('leads')
      .insert({ organization_id: orgAId, name: 'Lead Log' })
      .select()
      .single()
    leadAId = lead!.id
  })

  it('criar um lead grava um evento "created"', async () => {
    const { data } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'created')
    expect(data).toHaveLength(1)
  })

  it('mudar o responsável grava um evento "owner_changed" com valores antigo/novo', async () => {
    await clientA.from('leads').update({ owner_id: ownerId }).eq('id', leadAId)
    const { data } = await clientA
      .from('activity_log')
      .select('payload')
      .eq('record_id', leadAId)
      .eq('event_type', 'owner_changed')
    expect(data).toHaveLength(1)
    expect(data![0].payload.new_value).toBe(ownerId)
    expect(data![0].payload.old_value).toBeNull()
  })

  it('mudar o status grava um evento "status_changed"', async () => {
    await clientA.from('leads').update({ status: 'contatado' }).eq('id', leadAId)
    const { data } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'status_changed')
    expect(data).toHaveLength(1)
  })

  it('anexar e remover uma tag grava "tag_added" e "tag_removed"', async () => {
    await clientA.from('lead_tags').insert({ lead_id: leadAId, tag_id: tagAId })
    const { data: added } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'tag_added')
    expect(added).toHaveLength(1)

    await clientA.from('lead_tags').delete().eq('lead_id', leadAId).eq('tag_id', tagAId)
    const { data: removed } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'tag_removed')
    expect(removed).toHaveLength(1)
  })

  it('usuário B não vê activity_log da organização A', async () => {
    const { data } = await clientB.from('activity_log').select('*').eq('record_id', leadAId)
    expect(data).toEqual([])
  })

  it('cliente autenticado não consegue inserir direto em activity_log (só triggers escrevem)', async () => {
    const { error } = await clientA
      .from('activity_log')
      .insert({ organization_id: orgAId, record_type: 'lead', record_id: leadAId, event_type: 'created', payload: {} })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/activity-log.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140600_activity_log.sql
create type activity_event_type as enum (
  'created', 'owner_changed', 'tag_added', 'tag_removed', 'field_changed', 'status_changed', 'converted'
);

create table activity_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  record_type custom_field_entity not null,
  record_id uuid not null,
  event_type activity_event_type not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index activity_log_record_id_idx on activity_log (record_id, created_at desc);

alter table activity_log enable row level security;

create policy "activity_log_select_org" on activity_log
  for select using (organization_id in (select public.user_organization_ids()));

-- Nenhuma policy de insert/update/delete: só as funções de trigger abaixo (security definer,
-- dono da tabela) escrevem aqui. Clientes autenticados e anon não têm nenhum caminho de escrita.

create function public.log_lead_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.converted_contact_id is not null and old.converted_contact_id is null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'converted', jsonb_build_object('actor_id', auth.uid(), 'contact_id', new.converted_contact_id));
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  if new.status is distinct from old.status then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'status_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.status, 'new_value', new.status));
  end if;

  return new;
end;
$$;

create trigger lead_activity_log
  after insert or update on leads
  for each row execute function public.log_lead_activity();

create function public.log_contact_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  return new;
end;
$$;

create trigger contact_activity_log
  after insert or update on contacts
  for each row execute function public.log_contact_activity();

create function public.log_company_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  return new;
end;
$$;

create trigger company_activity_log
  after insert or update on companies
  for each row execute function public.log_company_activity();

create function public.log_lead_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from leads where id = new.lead_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'lead', new.lead_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from leads where id = old.lead_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'lead', old.lead_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger lead_tag_activity_log
  after insert or delete on lead_tags
  for each row execute function public.log_lead_tag_activity();

create function public.log_contact_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from contacts where id = new.contact_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'contact', new.contact_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from contacts where id = old.contact_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'contact', old.contact_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger contact_tag_activity_log
  after insert or delete on contact_tags
  for each row execute function public.log_contact_tag_activity();

create function public.log_company_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from companies where id = new.company_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'company', new.company_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from companies where id = old.company_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'company', old.company_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger company_tag_activity_log
  after insert or delete on company_tags
  for each row execute function public.log_company_tag_activity();
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/activity-log.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140600_activity_log.sql tests/integration/activity-log.test.ts src/types/database.types.ts
git commit -m "feat: activity_log populado automaticamente por triggers"
```

---

## Task 8: Tabela `saved_views` + RLS + teste

**Files:**
- Create: `supabase/migrations/20260830140700_saved_views.sql`
- Test: `tests/integration/saved-views.test.ts`

**Interfaces:**
- Produces: `saved_views (id, organization_id, owner_id, entity_type, name, filters, columns, sort,
  created_at)`. Views são pessoais nesta fase — RLS restringe leitura/escrita ao próprio
  `owner_id`, não só à organização.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/saved-views.test.ts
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

describe('saved_views: pessoais e isoladas por organização', () => {
  let clientA1: ReturnType<typeof createClient>
  let clientA2: ReturnType<typeof createClient>
  let orgAId: string
  let viewId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`view-a1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`view-a2-${suffix}@teste.local`, 'senha-teste-123')
    clientA1 = await signIn(`view-a1-${suffix}@teste.local`, 'senha-teste-123')
    clientA2 = await signIn(`view-a2-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA1.rpc('create_organization', {
      org_name: 'View Org', org_slug: `view-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id

    // clientA2 entra na mesma organização como segundo membro, via convite direto de teste
    // (mesma técnica usada pelos testes de invitations da Fase 0: cria membership via admin).
    const { data: userA2 } = await clientA2.auth.getUser()
    await admin.from('memberships').insert({ organization_id: orgAId, user_id: userA2.user!.id, role: 'vendedor' })

    const { data: view, error: errView } = await clientA1
      .from('saved_views')
      .insert({
        organization_id: orgAId, owner_id: (await clientA1.auth.getUser()).data.user!.id,
        entity_type: 'lead', name: 'Meus leads quentes',
        filters: { combinator: 'and', conditions: [{ field: 'temperature', operator: 'eq', value: 'quente' }] },
        columns: { visible: ['name', 'phone', 'owner_id'], order: ['name', 'phone', 'owner_id'], widths: {} },
        sort: { field: 'created_at', direction: 'desc' },
      })
      .select()
      .single()
    if (errView) throw errView
    viewId = view.id
  })

  it('o dono vê a própria view', async () => {
    const { data } = await clientA1.from('saved_views').select('*').eq('id', viewId)
    expect(data).toHaveLength(1)
  })

  it('outro membro da MESMA organização não vê a view pessoal do colega', async () => {
    const { data } = await clientA2.from('saved_views').select('*').eq('id', viewId)
    expect(data).toEqual([])
  })

  it('outro membro da mesma organização não consegue excluir a view pessoal do colega', async () => {
    await clientA2.from('saved_views').delete().eq('id', viewId)
    const { data } = await clientA1.from('saved_views').select('*').eq('id', viewId)
    expect(data).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/saved-views.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140700_saved_views.sql
create table saved_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  owner_id uuid not null references profiles(id),
  entity_type custom_field_entity not null,
  name text not null,
  filters jsonb not null default '{}',
  columns jsonb not null default '{}',
  sort jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index saved_views_owner_entity_idx on saved_views (owner_id, entity_type);

alter table saved_views enable row level security;

create policy "saved_views_select_own" on saved_views
  for select using (owner_id = auth.uid());
create policy "saved_views_insert_own" on saved_views
  for insert with check (
    owner_id = auth.uid() and organization_id in (select public.user_organization_ids())
  );
create policy "saved_views_update_own" on saved_views
  for update using (owner_id = auth.uid());
create policy "saved_views_delete_own" on saved_views
  for delete using (owner_id = auth.uid());
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/saved-views.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140700_saved_views.sql tests/integration/saved-views.test.ts src/types/database.types.ts
git commit -m "feat: saved_views pessoais por usuario"
```

---

## Task 9: RPC `convert_lead_to_contact` + teste

**Files:**
- Create: `supabase/migrations/20260830140800_convert_lead.sql`
- Test: `tests/integration/convert-lead.test.ts`

**Interfaces:**
- Consumes: `leads` (Task 2), `contacts` (Task 3).
- Produces: RPC `convert_lead_to_contact(p_lead_id uuid) returns contacts`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/convert-lead.test.ts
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

describe('convert_lead_to_contact', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let companyAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`conv-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`conv-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`conv-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`conv-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Conv A Org', org_slug: `conv-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Conv B Org', org_slug: `conv-b-org-${suffix}` })

    const { data: company } = await clientA
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Acme Conv' })
      .select()
      .single()
    companyAId = company!.id

    const { data: lead } = await clientA
      .from('leads')
      .insert({
        organization_id: orgAId, name: 'Pedro Alves', email: 'pedro@acme.com', phone: '11999990000',
        company_id: companyAId,
      })
      .select()
      .single()
    leadAId = lead!.id
  })

  it('converte o lead em contato, copiando os campos e linkando a empresa', async () => {
    const { data: contact, error } = await clientA.rpc('convert_lead_to_contact', { p_lead_id: leadAId })
    expect(error).toBeNull()
    expect(contact.name).toBe('Pedro Alves')
    expect(contact.email).toBe('pedro@acme.com')
    expect(contact.company_id).toBe(companyAId)
    expect(contact.converted_from_lead_id).toBe(leadAId)

    const { data: lead } = await clientA.from('leads').select('converted_at, converted_contact_id, status').eq('id', leadAId).single()
    expect(lead?.converted_at).not.toBeNull()
    expect(lead?.converted_contact_id).toBe(contact.id)
    expect(lead?.status).toBe('convertido')
  })

  it('grava um evento "converted" no activity_log do lead', async () => {
    const { data } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'converted')
    expect(data).toHaveLength(1)
  })

  it('usuário B não consegue converter um lead da organização A', async () => {
    const { error } = await clientB.rpc('convert_lead_to_contact', { p_lead_id: leadAId })
    expect(error).not.toBeNull()
  })

  it('converter um lead já convertido falha', async () => {
    const { error } = await clientA.rpc('convert_lead_to_contact', { p_lead_id: leadAId })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/convert-lead.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar a migration**

```sql
-- supabase/migrations/20260830140800_convert_lead.sql
create function public.convert_lead_to_contact(p_lead_id uuid)
returns contacts
language plpgsql
security definer
set search_path = public
as $$
declare
  src leads;
  new_contact contacts;
  is_member boolean;
begin
  select * into src from leads where id = p_lead_id;

  if not found then
    raise exception 'Lead não encontrado';
  end if;

  select exists(
    select 1 from memberships where organization_id = src.organization_id and user_id = auth.uid()
  ) into is_member;

  if not is_member then
    raise exception 'Você não tem acesso a este lead';
  end if;

  if src.converted_contact_id is not null then
    raise exception 'Este lead já foi convertido';
  end if;

  insert into contacts (
    organization_id, name, email, phone, company_id, position, city, state, country,
    owner_id, source, description, converted_from_lead_id
  ) values (
    src.organization_id, src.name, src.email, src.phone, src.company_id, src.position,
    src.city, src.state, src.country, src.owner_id, src.source, src.description, src.id
  )
  returning * into new_contact;

  update leads
    set converted_at = now(), converted_contact_id = new_contact.id, status = 'convertido'
    where id = p_lead_id;

  return new_contact;
end;
$$;

revoke all on function public.convert_lead_to_contact(uuid) from public;
revoke execute on function public.convert_lead_to_contact(uuid) from anon;
grant execute on function public.convert_lead_to_contact(uuid) to authenticated;
```

- [ ] **Step 4: Aplicar e rodar o teste**

Run: `npx supabase db reset && npm run test -- tests/integration/convert-lead.test.ts`
Expected: PASS

- [ ] **Step 5: Gerar tipos**

Run: `npx supabase gen types typescript --local > src/types/database.types.ts`

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260830140800_convert_lead.sql tests/integration/convert-lead.test.ts src/types/database.types.ts
git commit -m "feat: RPC de conversao de lead em contato"
```

---

## Task 10: Server Actions de CRUD para Leads, Contatos e Empresas + detecção de duplicidade

**Files:**
- Create: `src/server/duplicates.ts`
- Create: `src/server/leads.ts`, `src/server/leads.actions.ts`
- Create: `src/server/contacts.ts`, `src/server/contacts.actions.ts`
- Create: `src/server/companies.ts`, `src/server/companies.actions.ts`
- Test: `tests/integration/duplicates.test.ts`

**Interfaces:**
- Consumes: `leads`/`contacts`/`companies` (Tasks 1-3), `ActionResult<T>` (`src/server/action-result.ts`,
  Fase 0).
- Produces: `findDuplicatesWithClient(supabase, organizationId, {email, phone})`,
  `createLeadWithClient`/`updateLeadWithClient`/`deleteLeadWithClient` (e equivalentes para
  contact/company) — consumidos pelas telas das Tasks 21-25. Actions: `createLead`, `updateLead`,
  `deleteLead`, `checkDuplicates`, `createContact`, `updateContact`, `deleteContact`,
  `createCompany`, `updateCompany`, `deleteCompany`.

RLS já impede escrita cross-tenant (Tasks 1-3) — estas funções não repetem essa checagem, só
chamam `.from(...)` direto, mesmo padrão de `createDefaultPipelineWithClient` (Fase 0).

- [ ] **Step 1: Escrever o teste de duplicidade (falha primeiro)**

```ts
// tests/integration/duplicates.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { findDuplicatesWithClient } from '@/server/duplicates'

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

describe('findDuplicatesWithClient', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`dup-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`dup-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Dup Org', org_slug: `dup-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Existente', email: 'duplicado@teste.local' })
    await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Existente', phone: '11988887777' })
  })

  it('encontra lead existente pelo e-mail', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { email: 'duplicado@teste.local' })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ type: 'lead', name: 'Lead Existente' })
  })

  it('encontra contato existente pelo telefone', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { phone: '11988887777' })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ type: 'contact', name: 'Contato Existente' })
  })

  it('retorna lista vazia quando não há duplicidade', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { email: 'ninguem@teste.local' })
    expect(results).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/duplicates.test.ts`
Expected: FAIL (`@/server/duplicates` não existe)

- [ ] **Step 3: Criar `src/server/duplicates.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type DuplicateMatch = { type: 'lead' | 'contact'; id: string; name: string }

export async function findDuplicatesWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  criteria: { email?: string; phone?: string }
): Promise<DuplicateMatch[]> {
  if (!criteria.email && !criteria.phone) return []

  const matches: DuplicateMatch[] = []
  const seen = new Set<string>()

  for (const [table, type] of [['leads', 'lead'], ['contacts', 'contact']] as const) {
    const queries: Array<ReturnType<typeof supabase.from>> = []
    if (criteria.email) {
      queries.push(
        supabase.from(table).select('id, name').eq('organization_id', organizationId).eq('email', criteria.email)
      )
    }
    if (criteria.phone) {
      queries.push(
        supabase.from(table).select('id, name').eq('organization_id', organizationId).eq('phone', criteria.phone)
      )
    }

    for (const query of queries) {
      const { data, error } = await query
      if (error) throw new Error(`Não foi possível checar duplicidade em ${table}.`)
      for (const row of (data ?? []) as { id: string; name: string }[]) {
        const key = `${type}:${row.id}`
        if (seen.has(key)) continue
        seen.add(key)
        matches.push({ type, id: row.id, name: row.name })
      }
    }
  }

  return matches
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/duplicates.test.ts`
Expected: PASS

- [ ] **Step 5: Criar `src/server/leads.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type LeadInput = {
  name: string
  phone?: string
  email?: string
  company_id?: string | null
  position?: string
  city?: string
  state?: string
  country?: string
  source?: string
  campaign?: string
  owner_id?: string | null
  status?: Database['public']['Enums']['lead_status']
  temperature?: Database['public']['Enums']['lead_temperature']
  description?: string
}

export async function createLeadWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: LeadInput
) {
  const { data, error } = await supabase
    .from('leads')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o lead.')
  return data
}

export async function updateLeadWithClient(
  supabase: SupabaseClient<Database>,
  leadId: string,
  input: Partial<LeadInput>
) {
  const { data, error } = await supabase
    .from('leads')
    .update(input)
    .eq('id', leadId)
    .select()
    .single()

  if (error) throw new Error('Não foi possível atualizar o lead.')
  return data
}

export async function deleteLeadWithClient(supabase: SupabaseClient<Database>, leadId: string) {
  const { data, error } = await supabase.from('leads').delete().eq('id', leadId).select()
  if (error) throw new Error('Não foi possível excluir o lead.')
  if (!data || data.length === 0) throw new Error('Lead não encontrado.')
}
```

- [ ] **Step 6: Criar `src/server/leads.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createLeadWithClient, updateLeadWithClient, deleteLeadWithClient } from './leads'
import type { LeadInput } from './leads'
import { findDuplicatesWithClient } from './duplicates'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Lead = Database['public']['Tables']['leads']['Row']

export async function createLead(organizationId: string, input: LeadInput): Promise<ActionResult<Lead>> {
  try {
    const supabase = await createClient()
    const data = await createLeadWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateLead(leadId: string, input: Partial<LeadInput>): Promise<ActionResult<Lead>> {
  try {
    const supabase = await createClient()
    const data = await updateLeadWithClient(supabase, leadId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteLead(leadId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteLeadWithClient(supabase, leadId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function checkDuplicates(
  organizationId: string,
  criteria: { email?: string; phone?: string }
): Promise<ActionResult<Awaited<ReturnType<typeof findDuplicatesWithClient>>>> {
  try {
    const supabase = await createClient()
    const data = await findDuplicatesWithClient(supabase, organizationId, criteria)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 7: Criar `src/server/contacts.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type ContactInput = {
  name: string
  avatar_url?: string
  email?: string
  phone?: string
  whatsapp?: string
  position?: string
  company_id?: string | null
  birthday?: string
  city?: string
  state?: string
  country?: string
  owner_id?: string | null
  source?: string
  description?: string
}

export async function createContactWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: ContactInput
) {
  const { data, error } = await supabase
    .from('contacts')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o contato.')
  return data
}

export async function updateContactWithClient(
  supabase: SupabaseClient<Database>,
  contactId: string,
  input: Partial<ContactInput>
) {
  const { data, error } = await supabase
    .from('contacts')
    .update(input)
    .eq('id', contactId)
    .select()
    .single()

  if (error) throw new Error('Não foi possível atualizar o contato.')
  return data
}

export async function deleteContactWithClient(supabase: SupabaseClient<Database>, contactId: string) {
  const { data, error } = await supabase.from('contacts').delete().eq('id', contactId).select()
  if (error) throw new Error('Não foi possível excluir o contato.')
  if (!data || data.length === 0) throw new Error('Contato não encontrado.')
}
```

- [ ] **Step 8: Criar `src/server/contacts.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createContactWithClient, updateContactWithClient, deleteContactWithClient } from './contacts'
import type { ContactInput } from './contacts'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Contact = Database['public']['Tables']['contacts']['Row']

export async function createContact(organizationId: string, input: ContactInput): Promise<ActionResult<Contact>> {
  try {
    const supabase = await createClient()
    const data = await createContactWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateContact(contactId: string, input: Partial<ContactInput>): Promise<ActionResult<Contact>> {
  try {
    const supabase = await createClient()
    const data = await updateContactWithClient(supabase, contactId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteContact(contactId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteContactWithClient(supabase, contactId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 9: Criar `src/server/companies.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type CompanyInput = {
  name: string
  domain?: string
  segment?: string
  size?: string
  phone?: string
  address?: string
  city?: string
  state?: string
  country?: string
  owner_id?: string | null
  description?: string
}

export async function createCompanyWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: CompanyInput
) {
  const { data, error } = await supabase
    .from('companies')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a empresa.')
  return data
}

export async function updateCompanyWithClient(
  supabase: SupabaseClient<Database>,
  companyId: string,
  input: Partial<CompanyInput>
) {
  const { data, error } = await supabase
    .from('companies')
    .update(input)
    .eq('id', companyId)
    .select()
    .single()

  if (error) throw new Error('Não foi possível atualizar a empresa.')
  return data
}

export async function deleteCompanyWithClient(supabase: SupabaseClient<Database>, companyId: string) {
  const { data, error } = await supabase.from('companies').delete().eq('id', companyId).select()
  if (error) throw new Error('Não foi possível excluir a empresa.')
  if (!data || data.length === 0) throw new Error('Empresa não encontrada.')
}
```

- [ ] **Step 10: Criar `src/server/companies.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createCompanyWithClient, updateCompanyWithClient, deleteCompanyWithClient } from './companies'
import type { CompanyInput } from './companies'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Company = Database['public']['Tables']['companies']['Row']

export async function createCompany(organizationId: string, input: CompanyInput): Promise<ActionResult<Company>> {
  try {
    const supabase = await createClient()
    const data = await createCompanyWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateCompany(companyId: string, input: Partial<CompanyInput>): Promise<ActionResult<Company>> {
  try {
    const supabase = await createClient()
    const data = await updateCompanyWithClient(supabase, companyId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteCompany(companyId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteCompanyWithClient(supabase, companyId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 11: Commit**

```bash
git add src/server/duplicates.ts src/server/leads.ts src/server/leads.actions.ts src/server/contacts.ts src/server/contacts.actions.ts src/server/companies.ts src/server/companies.actions.ts tests/integration/duplicates.test.ts
git commit -m "feat: server actions de CRUD para leads, contatos e empresas"
```

---

## Task 11: Sistema de Tags (criar + anexar + remover) + helper de tabelas por entidade

**Files:**
- Create: `src/server/entity-tables.ts`
- Create: `src/server/tags.ts`, `src/server/tags.actions.ts`
- Test: `tests/integration/tags-actions.test.ts`

**Interfaces:**
- Produces: `EntityType = 'lead' | 'contact' | 'company'`, `tableForEntity(type)`,
  `tagJunctionForEntity(type)`, `tagColumnForEntity(type)` — reusados pelas Tasks 12, 13, 15.
  Actions: `createTag`, `attachTag`, `detachTag`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/tags-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createTagWithClient, attachTagWithClient, detachTagWithClient } from '@/server/tags'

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

describe('tags: criar, anexar e remover', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tagact-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`tagact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'TagAct Org', org_slug: `tagact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead TagAct' }).select().single()
    leadAId = lead!.id
  })

  it('cria uma tag', async () => {
    const tag = await createTagWithClient(clientA as never, orgAId, 'Prioridade', '#b45309')
    expect(tag.name).toBe('Prioridade')
  })

  it('anexa e remove uma tag de um lead', async () => {
    const tag = await createTagWithClient(clientA as never, orgAId, 'Follow-up', '#12867c')
    await attachTagWithClient(clientA as never, 'lead', leadAId, tag.id)

    const { data: attached } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag.id)
    expect(attached).toHaveLength(1)

    await detachTagWithClient(clientA as never, 'lead', leadAId, tag.id)
    const { data: detached } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag.id)
    expect(detached).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/tags-actions.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/entity-tables.ts`**

```ts
export type EntityType = 'lead' | 'contact' | 'company'

export function tableForEntity(type: EntityType): 'leads' | 'contacts' | 'companies' {
  return type === 'lead' ? 'leads' : type === 'contact' ? 'contacts' : 'companies'
}

export function tagJunctionForEntity(type: EntityType): 'lead_tags' | 'contact_tags' | 'company_tags' {
  return type === 'lead' ? 'lead_tags' : type === 'contact' ? 'contact_tags' : 'company_tags'
}

export function tagColumnForEntity(type: EntityType): 'lead_id' | 'contact_id' | 'company_id' {
  return type === 'lead' ? 'lead_id' : type === 'contact' ? 'contact_id' : 'company_id'
}
```

- [ ] **Step 4: Criar `src/server/tags.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { tagJunctionForEntity, tagColumnForEntity, type EntityType } from './entity-tables'

export async function createTagWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  name: string,
  color?: string
) {
  const { data, error } = await supabase
    .from('tags')
    .insert({ organization_id: organizationId, name, ...(color ? { color } : {}) })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a tag. Verifique se o nome já não existe.')
  return data
}

export async function attachTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  entityId: string,
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const { error } = await supabase.from(junction).insert({ [column]: entityId, tag_id: tagId } as never)
  if (error) throw new Error('Não foi possível anexar a tag.')
}

export async function detachTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  entityId: string,
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const { error } = await supabase.from(junction).delete().eq(column, entityId).eq('tag_id', tagId)
  if (error) throw new Error('Não foi possível remover a tag.')
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/tags-actions.test.ts`
Expected: PASS

- [ ] **Step 6: Criar `src/server/tags.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createTagWithClient, attachTagWithClient, detachTagWithClient } from './tags'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Tag = Database['public']['Tables']['tags']['Row']

export async function createTag(organizationId: string, name: string, color?: string): Promise<ActionResult<Tag>> {
  try {
    const supabase = await createClient()
    const data = await createTagWithClient(supabase, organizationId, name, color)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function attachTag(entityType: EntityType, entityId: string, tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await attachTagWithClient(supabase, entityType, entityId, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function detachTag(entityType: EntityType, entityId: string, tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await detachTagWithClient(supabase, entityType, entityId, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 7: Commit**

```bash
git add src/server/entity-tables.ts src/server/tags.ts src/server/tags.actions.ts tests/integration/tags-actions.test.ts
git commit -m "feat: server actions de tags (criar, anexar, remover)"
```

---

## Task 12: Server Actions de Custom Fields (definições + valores)

**Files:**
- Create: `src/server/custom-fields.ts`, `src/server/custom-fields.actions.ts`
- Test: `tests/integration/custom-fields-actions.test.ts`

**Interfaces:**
- Consumes: `custom_field_definitions`/`custom_field_values` (Task 5), `EntityType` (Task 11).
- Produces: `createCustomFieldDefinitionWithClient`, `listCustomFieldDefinitionsWithClient`,
  `upsertCustomFieldValueWithClient`, `listCustomFieldValuesWithClient`. Actions:
  `createCustomFieldDefinition`, `upsertCustomFieldValue`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/custom-fields-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createCustomFieldDefinitionWithClient,
  upsertCustomFieldValueWithClient,
  listCustomFieldValuesWithClient,
} from '@/server/custom-fields'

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

describe('custom fields: definições e valores via server functions', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`cfact-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`cfact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'CFAct Org', org_slug: `cfact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead CFAct' }).select().single()
    leadAId = lead!.id
  })

  it('cria uma definição de custom field', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Orçamento estimado', field_type: 'currency',
    })
    expect(def.name).toBe('Orçamento estimado')
  })

  it('grava e lista o valor de um custom field para um registro', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Segmento', field_type: 'text',
    })
    await upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, 'Varejo')

    const values = await listCustomFieldValuesWithClient(clientA as never, leadAId)
    const match = values.find((v) => v.definition_id === def.id)
    expect(match?.value).toBe('Varejo')
  })

  it('upsert de valor existente atualiza em vez de duplicar', async () => {
    const def = await createCustomFieldDefinitionWithClient(clientA as never, orgAId, {
      entity_type: 'lead', name: 'Prioridade Interna', field_type: 'checkbox',
    })
    await upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, true)
    await upsertCustomFieldValueWithClient(clientA as never, orgAId, def.id, leadAId, false)

    const values = await listCustomFieldValuesWithClient(clientA as never, leadAId)
    const matches = values.filter((v) => v.definition_id === def.id)
    expect(matches).toHaveLength(1)
    expect(matches[0].value).toBe(false)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/custom-fields-actions.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/custom-fields.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { EntityType } from './entity-tables'

type FieldType = Database['public']['Enums']['custom_field_type']

export type CustomFieldDefinitionInput = {
  entity_type: EntityType
  name: string
  field_type: FieldType
  options?: { value: string; label: string }[]
  required?: boolean
  position?: number
}

export async function createCustomFieldDefinitionWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: CustomFieldDefinitionInput
) {
  const { data, error } = await supabase
    .from('custom_field_definitions')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o campo personalizado.')
  return data
}

export async function listCustomFieldDefinitionsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  entityType: EntityType
) {
  const { data, error } = await supabase
    .from('custom_field_definitions')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('entity_type', entityType)
    .order('position')

  if (error) throw new Error('Não foi possível carregar os campos personalizados.')
  return data
}

export async function upsertCustomFieldValueWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  definitionId: string,
  recordId: string,
  value: unknown
) {
  const { error } = await supabase
    .from('custom_field_values')
    .upsert(
      { organization_id: organizationId, definition_id: definitionId, record_id: recordId, value: value as never },
      { onConflict: 'definition_id,record_id' }
    )

  if (error) throw new Error('Valor inválido para este campo personalizado.')
}

export async function listCustomFieldValuesWithClient(supabase: SupabaseClient<Database>, recordId: string) {
  const { data, error } = await supabase.from('custom_field_values').select('*').eq('record_id', recordId)
  if (error) throw new Error('Não foi possível carregar os valores dos campos personalizados.')
  return data
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/custom-fields-actions.test.ts`
Expected: PASS

- [ ] **Step 5: Criar `src/server/custom-fields.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createCustomFieldDefinitionWithClient,
  upsertCustomFieldValueWithClient,
} from './custom-fields'
import type { CustomFieldDefinitionInput } from './custom-fields'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type CustomFieldDefinition = Database['public']['Tables']['custom_field_definitions']['Row']

export async function createCustomFieldDefinition(
  organizationId: string,
  input: CustomFieldDefinitionInput
): Promise<ActionResult<CustomFieldDefinition>> {
  try {
    const supabase = await createClient()
    const data = await createCustomFieldDefinitionWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function upsertCustomFieldValue(
  organizationId: string,
  definitionId: string,
  recordId: string,
  value: unknown
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await upsertCustomFieldValueWithClient(supabase, organizationId, definitionId, recordId, value)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 6: Commit**

```bash
git add src/server/custom-fields.ts src/server/custom-fields.actions.ts tests/integration/custom-fields-actions.test.ts
git commit -m "feat: server actions de definicoes e valores de custom fields"
```

---

## Task 13: Server Actions de Notas (criar, editar, excluir, fixar)

**Files:**
- Create: `src/server/notes.ts`, `src/server/notes.actions.ts`
- Test: `tests/integration/notes-actions.test.ts`

**Interfaces:**
- Consumes: `notes` (Task 6), `EntityType` (Task 11).
- Produces: `createNoteWithClient`, `updateNoteWithClient`, `deleteNoteWithClient`,
  `togglePinNoteWithClient`, `listNotesWithClient`. Actions: `createNote`, `updateNote`,
  `deleteNote`, `togglePinNote`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/notes-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createNoteWithClient, updateNoteWithClient, deleteNoteWithClient,
  togglePinNoteWithClient, listNotesWithClient,
} from '@/server/notes'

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

describe('notes: CRUD via server functions', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string
  let authorId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`noteact-a-${suffix}@teste.local`, 'senha-teste-123')
    authorId = user.id
    clientA = await signIn(`noteact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'NoteAct Org', org_slug: `noteact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead NoteAct' }).select().single()
    leadAId = lead!.id
  })

  it('cria, edita, fixa e exclui uma nota', async () => {
    const note = await createNoteWithClient(clientA as never, orgAId, 'lead', leadAId, authorId, 'Primeira nota')
    expect(note.content).toBe('Primeira nota')
    expect(note.pinned).toBe(false)

    const updated = await updateNoteWithClient(clientA as never, note.id, 'Nota editada')
    expect(updated.content).toBe('Nota editada')

    const pinned = await togglePinNoteWithClient(clientA as never, note.id, true)
    expect(pinned.pinned).toBe(true)

    await deleteNoteWithClient(clientA as never, note.id)
    const remaining = await listNotesWithClient(clientA as never, leadAId)
    expect(remaining.find((n) => n.id === note.id)).toBeUndefined()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/notes-actions.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/notes.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { EntityType } from './entity-tables'

export async function createNoteWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  recordType: EntityType,
  recordId: string,
  authorId: string,
  content: string
) {
  const { data, error } = await supabase
    .from('notes')
    .insert({ organization_id: organizationId, record_type: recordType, record_id: recordId, author_id: authorId, content })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a nota.')
  return data
}

export async function updateNoteWithClient(supabase: SupabaseClient<Database>, noteId: string, content: string) {
  const { data, error } = await supabase.from('notes').update({ content }).eq('id', noteId).select().single()
  if (error) throw new Error('Não foi possível atualizar a nota.')
  return data
}

export async function deleteNoteWithClient(supabase: SupabaseClient<Database>, noteId: string) {
  const { data, error } = await supabase.from('notes').delete().eq('id', noteId).select()
  if (error) throw new Error('Não foi possível excluir a nota.')
  if (!data || data.length === 0) throw new Error('Nota não encontrada.')
}

export async function togglePinNoteWithClient(supabase: SupabaseClient<Database>, noteId: string, pinned: boolean) {
  const { data, error } = await supabase.from('notes').update({ pinned }).eq('id', noteId).select().single()
  if (error) throw new Error('Não foi possível fixar/desafixar a nota.')
  return data
}

export async function listNotesWithClient(supabase: SupabaseClient<Database>, recordId: string) {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('record_id', recordId)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) throw new Error('Não foi possível carregar as notas.')
  return data
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/notes-actions.test.ts`
Expected: PASS

- [ ] **Step 5: Criar `src/server/notes.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createNoteWithClient, updateNoteWithClient, deleteNoteWithClient, togglePinNoteWithClient,
} from './notes'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Note = Database['public']['Tables']['notes']['Row']

export async function createNote(
  organizationId: string, recordType: EntityType, recordId: string, authorId: string, content: string
): Promise<ActionResult<Note>> {
  try {
    const supabase = await createClient()
    const data = await createNoteWithClient(supabase, organizationId, recordType, recordId, authorId, content)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateNote(noteId: string, content: string): Promise<ActionResult<Note>> {
  try {
    const supabase = await createClient()
    const data = await updateNoteWithClient(supabase, noteId, content)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteNote(noteId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteNoteWithClient(supabase, noteId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function togglePinNote(noteId: string, pinned: boolean): Promise<ActionResult<Note>> {
  try {
    const supabase = await createClient()
    const data = await togglePinNoteWithClient(supabase, noteId, pinned)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 6: Commit**

```bash
git add src/server/notes.ts src/server/notes.actions.ts tests/integration/notes-actions.test.ts
git commit -m "feat: server actions de notas (criar, editar, fixar, excluir)"
```

---

## Task 14: Server Actions de Views Salvas

**Files:**
- Create: `src/server/saved-views.ts`, `src/server/saved-views.actions.ts`
- Test: `tests/integration/saved-views-actions.test.ts`

**Interfaces:**
- Consumes: `saved_views` (Task 8), `EntityType` (Task 11).
- Produces: `createSavedViewWithClient`, `updateSavedViewWithClient`, `deleteSavedViewWithClient`,
  `listSavedViewsWithClient`. Actions: `createSavedView`, `updateSavedView`, `deleteSavedView`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/saved-views-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createSavedViewWithClient, updateSavedViewWithClient, deleteSavedViewWithClient, listSavedViewsWithClient,
} from '@/server/saved-views'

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

describe('saved_views: CRUD via server functions', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let ownerId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`viewact-a-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = user.id
    clientA = await signIn(`viewact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'ViewAct Org', org_slug: `viewact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
  })

  it('cria, atualiza, lista e exclui uma view salva', async () => {
    const view = await createSavedViewWithClient(clientA as never, orgAId, ownerId, 'lead', 'Meus leads quentes', {
      filters: { combinator: 'and', conditions: [] }, columns: { visible: [], order: [], widths: {} }, sort: { field: 'created_at', direction: 'desc' },
    })
    expect(view.name).toBe('Meus leads quentes')

    const updated = await updateSavedViewWithClient(clientA as never, view.id, { name: 'Renomeada' })
    expect(updated.name).toBe('Renomeada')

    const list = await listSavedViewsWithClient(clientA as never, ownerId, 'lead')
    expect(list.find((v) => v.id === view.id)).toBeTruthy()

    await deleteSavedViewWithClient(clientA as never, view.id)
    const listAfter = await listSavedViewsWithClient(clientA as never, ownerId, 'lead')
    expect(listAfter.find((v) => v.id === view.id)).toBeUndefined()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/saved-views-actions.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/saved-views.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { EntityType } from './entity-tables'

type SavedViewState = {
  filters: { combinator: 'and' | 'or'; conditions: { field: string; operator: string; value: unknown }[] }
  columns: { visible: string[]; order: string[]; widths: Record<string, number> }
  sort: { field: string; direction: 'asc' | 'desc' }
}

export async function createSavedViewWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  ownerId: string,
  entityType: EntityType,
  name: string,
  state: SavedViewState
) {
  const { data, error } = await supabase
    .from('saved_views')
    .insert({
      organization_id: organizationId, owner_id: ownerId, entity_type: entityType, name,
      filters: state.filters as never, columns: state.columns as never, sort: state.sort as never,
    })
    .select()
    .single()

  if (error) throw new Error('Não foi possível salvar a view.')
  return data
}

export async function updateSavedViewWithClient(
  supabase: SupabaseClient<Database>,
  viewId: string,
  input: Partial<{ name: string } & SavedViewState>
) {
  const { data, error } = await supabase.from('saved_views').update(input as never).eq('id', viewId).select().single()
  if (error) throw new Error('Não foi possível atualizar a view.')
  return data
}

export async function deleteSavedViewWithClient(supabase: SupabaseClient<Database>, viewId: string) {
  const { data, error } = await supabase.from('saved_views').delete().eq('id', viewId).select()
  if (error) throw new Error('Não foi possível excluir a view.')
  if (!data || data.length === 0) throw new Error('View não encontrada.')
}

export async function listSavedViewsWithClient(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  entityType: EntityType
) {
  const { data, error } = await supabase
    .from('saved_views')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('entity_type', entityType)
    .order('created_at')

  if (error) throw new Error('Não foi possível carregar as views salvas.')
  return data
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/saved-views-actions.test.ts`
Expected: PASS

- [ ] **Step 5: Criar `src/server/saved-views.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { createSavedViewWithClient, updateSavedViewWithClient, deleteSavedViewWithClient } from './saved-views'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type SavedView = Database['public']['Tables']['saved_views']['Row']
type SavedViewState = Parameters<typeof createSavedViewWithClient>[5]

export async function createSavedView(
  organizationId: string, ownerId: string, entityType: EntityType, name: string, state: SavedViewState
): Promise<ActionResult<SavedView>> {
  try {
    const supabase = await createClient()
    const data = await createSavedViewWithClient(supabase, organizationId, ownerId, entityType, name, state)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateSavedView(
  viewId: string, input: Partial<{ name: string } & SavedViewState>
): Promise<ActionResult<SavedView>> {
  try {
    const supabase = await createClient()
    const data = await updateSavedViewWithClient(supabase, viewId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteSavedView(viewId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteSavedViewWithClient(supabase, viewId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 6: Commit**

```bash
git add src/server/saved-views.ts src/server/saved-views.actions.ts tests/integration/saved-views-actions.test.ts
git commit -m "feat: server actions de views salvas"
```

---

## Task 15: Server Actions de Bulk Operations (trocar responsável, tag, excluir)

**Files:**
- Create: `src/server/bulk-actions.ts`, `src/server/bulk-actions.actions.ts`
- Test: `tests/integration/bulk-actions.test.ts`

**Interfaces:**
- Consumes: `tableForEntity`/`tagJunctionForEntity`/`tagColumnForEntity` (Task 11).
- Produces: `bulkUpdateOwnerWithClient`, `bulkAddTagWithClient`, `bulkRemoveTagWithClient`,
  `bulkDeleteWithClient` — cada uma é uma única query `.in('id', ids)`, então os triggers de
  `activity_log` (Task 7) disparam uma vez por linha afetada automaticamente, sem lógica extra
  aqui. Actions: `bulkUpdateOwner`, `bulkAddTag`, `bulkRemoveTag`, `bulkDelete`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/bulk-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  bulkUpdateOwnerWithClient, bulkAddTagWithClient, bulkRemoveTagWithClient, bulkDeleteWithClient,
} from '@/server/bulk-actions'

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

describe('bulk actions: trocar responsável, tag, excluir', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let ownerId: string
  let leadIds: string[]
  let tagId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`bulk-a-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = user.id
    clientA = await signIn(`bulk-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Bulk Org', org_slug: `bulk-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    const { data: leads } = await clientA
      .from('leads')
      .insert([
        { organization_id: orgAId, name: 'Lead Bulk 1' },
        { organization_id: orgAId, name: 'Lead Bulk 2' },
        { organization_id: orgAId, name: 'Lead Bulk 3' },
      ])
      .select()
    leadIds = leads!.map((l) => l.id)

    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Bulk Tag' }).select().single()
    tagId = tag!.id
  })

  it('atualiza o responsável de vários leads de uma vez', async () => {
    await bulkUpdateOwnerWithClient(clientA as never, 'lead', leadIds, ownerId)
    const { data } = await clientA.from('leads').select('owner_id').in('id', leadIds)
    expect(data!.every((l) => l.owner_id === ownerId)).toBe(true)
  })

  it('anexa e remove tag de vários leads de uma vez', async () => {
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    const { data: attached } = await clientA.from('lead_tags').select('*').in('lead_id', leadIds).eq('tag_id', tagId)
    expect(attached).toHaveLength(3)

    await bulkRemoveTagWithClient(clientA as never, 'lead', leadIds, tagId)
    const { data: removed } = await clientA.from('lead_tags').select('*').in('lead_id', leadIds).eq('tag_id', tagId)
    expect(removed).toEqual([])
  })

  it('adicionar a mesma tag duas vezes não duplica nem falha', async () => {
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    const { data } = await clientA.from('lead_tags').select('*').in('lead_id', leadIds).eq('tag_id', tagId)
    expect(data).toHaveLength(3)
  })

  it('exclui vários leads de uma vez', async () => {
    await bulkDeleteWithClient(clientA as never, 'lead', leadIds)
    const { data } = await clientA.from('leads').select('*').in('id', leadIds)
    expect(data).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/bulk-actions.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/bulk-actions.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { tableForEntity, tagJunctionForEntity, tagColumnForEntity, type EntityType } from './entity-tables'

export async function bulkUpdateOwnerWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[],
  ownerId: string
) {
  const table = tableForEntity(entityType)
  const { error } = await supabase.from(table).update({ owner_id: ownerId } as never).in('id', ids)
  if (error) throw new Error('Não foi possível atualizar o responsável em massa.')
}

export async function bulkAddTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[],
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const rows = ids.map((id) => ({ [column]: id, tag_id: tagId }))
  const { error } = await supabase
    .from(junction)
    .upsert(rows as never, { onConflict: `${column},tag_id`, ignoreDuplicates: true })
  if (error) throw new Error('Não foi possível adicionar a tag em massa.')
}

export async function bulkRemoveTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[],
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const { error } = await supabase.from(junction).delete().in(column, ids).eq('tag_id', tagId)
  if (error) throw new Error('Não foi possível remover a tag em massa.')
}

export async function bulkDeleteWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[]
) {
  const table = tableForEntity(entityType)
  const { error } = await supabase.from(table).delete().in('id', ids)
  if (error) throw new Error('Não foi possível excluir os registros selecionados.')
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/bulk-actions.test.ts`
Expected: PASS

- [ ] **Step 5: Criar `src/server/bulk-actions.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import {
  bulkUpdateOwnerWithClient, bulkAddTagWithClient, bulkRemoveTagWithClient, bulkDeleteWithClient,
} from './bulk-actions'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'

export async function bulkUpdateOwner(entityType: EntityType, ids: string[], ownerId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkUpdateOwnerWithClient(supabase, entityType, ids, ownerId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function bulkAddTag(entityType: EntityType, ids: string[], tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkAddTagWithClient(supabase, entityType, ids, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function bulkRemoveTag(entityType: EntityType, ids: string[], tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkRemoveTagWithClient(supabase, entityType, ids, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function bulkDelete(entityType: EntityType, ids: string[]): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkDeleteWithClient(supabase, entityType, ids)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 6: Commit**

```bash
git add src/server/bulk-actions.ts src/server/bulk-actions.actions.ts tests/integration/bulk-actions.test.ts
git commit -m "feat: server actions de bulk operations"
```

---

## Task 15b: Correção cross-cutting — trigger de activity_log falha ao excluir registro com tag anexada

**Contexto (por que esta task existe):** a review da Task 15 descobriu um bug real e já presente em
código mesclado (Task 10, `deleteLeadWithClient`/`deleteContactWithClient`/`deleteCompanyWithClient`
em `src/server/leads.ts`/`contacts.ts`/`companies.ts`): excluir um lead/contato/empresa que tem
qualquer tag anexada falha com violação de `NOT NULL` em `activity_log.organization_id`. Causa raiz:
o `ON DELETE CASCADE` das FKs de `lead_tags`/`contact_tags`/`company_tags` para
`leads`/`contacts`/`companies` (`supabase/migrations/20260830140300_tags.sql`) dispara os triggers
`log_lead_tag_activity`/`log_contact_tag_activity`/`log_company_tag_activity`
(`supabase/migrations/20260830140600_activity_log.sql`) num momento em que a linha pai já não é
visível para o `select organization_id from leads where id = old.lead_id` dentro do próprio
trigger (comportamento documentado do Postgres: a ação RI de cascade roda como sub-comando após a
linha pai já ter sido removida do heap) — `org_id` vem `NULL`, e o `insert into activity_log`
seguinte viola a constraint. A Task 15 contornou isso só no bulk-delete (deletando as junções antes
dos registros, em duas chamadas separadas — não atômico); esta task corrige a causa raiz no
trigger, o que também resolve o bug já ativo nas 3 funções de delete de entidade única da Task 10
sem precisar tocar nelas.

**Files:**
- Create: `supabase/migrations/20260830140900_fix_tag_activity_cascade_delete.sql`
- Modify: `src/server/bulk-actions.ts` (reverter `bulkDeleteWithClient` para a query única do brief
  original da Task 15 — o workaround de duas etapas deixa de ser necessário)
- Modify: `tests/integration/bulk-actions.test.ts` (tornar deliberado o teste que hoje só cobre o
  cenário por acidente de ordem de execução)
- Create: `tests/integration/delete-cascade-tags.test.ts` (teste de regressão para as 3 funções de
  delete de entidade única da Task 10, que hoje não têm nenhum teste cobrindo delete)

**Interfaces:**
- Consumes: `deleteLeadWithClient`/`deleteContactWithClient`/`deleteCompanyWithClient` (Task 10),
  `bulkDeleteWithClient` (Task 15), `createTagWithClient`/`attachTagWithClient` (Task 11).
- Produces: nada novo — só corrige comportamento existente. Nenhuma assinatura muda.

- [ ] **Step 1: Escrever o teste de regressão (falha primeiro, contra o código atual)**

```ts
// tests/integration/delete-cascade-tags.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { deleteLeadWithClient } from '@/server/leads'
import { deleteContactWithClient } from '@/server/contacts'
import { deleteCompanyWithClient } from '@/server/companies'
import { createTagWithClient, attachTagWithClient } from '@/server/tags'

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

describe('excluir registro com tag anexada não viola activity_log.organization_id', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let tagId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`delcascade-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`delcascade-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'DelCascade Org', org_slug: `delcascade-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const tag = await createTagWithClient(clientA as never, orgAId, 'Tag Cascade')
    tagId = tag.id
  })

  it('exclui um lead com tag anexada sem erro', async () => {
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Cascade' }).select().single()
    await attachTagWithClient(clientA as never, 'lead', lead!.id, tagId)
    await expect(deleteLeadWithClient(clientA as never, lead!.id)).resolves.not.toThrow()
  })

  it('exclui um contato com tag anexada sem erro', async () => {
    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Cascade' }).select().single()
    await attachTagWithClient(clientA as never, 'contact', contact!.id, tagId)
    await expect(deleteContactWithClient(clientA as never, contact!.id)).resolves.not.toThrow()
  })

  it('exclui uma empresa com tag anexada sem erro', async () => {
    const { data: company } = await clientA.from('companies').insert({ organization_id: orgAId, name: 'Empresa Cascade' }).select().single()
    await attachTagWithClient(clientA as never, 'company', company!.id, tagId)
    await expect(deleteCompanyWithClient(clientA as never, company!.id)).resolves.not.toThrow()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/delete-cascade-tags.test.ts`
Expected: FAIL — as 3 asserções `resolves.not.toThrow()` devem rejeitar, com mensagem de erro do
Postgres mencionando violação de `not-null constraint` em `activity_log.organization_id` (o erro
genérico em português das `*WithClient` mascara isso, mas a promise deve rejeitar).

- [ ] **Step 3: Criar a migration com o fix**

```sql
-- supabase/migrations/20260830140900_fix_tag_activity_cascade_delete.sql
-- Quando um lead/contato/empresa é excluído e tem tags anexadas, o ON DELETE CASCADE das FKs de
-- lead_tags/contact_tags/company_tags dispara estes triggers num momento em que a linha pai já
-- não é visível para o SELECT abaixo (comportamento documentado do Postgres: a ação de cascade
-- roda como sub-comando após a linha pai já ter sido removida do heap). org_id vem NULL e o INSERT
-- em activity_log violava a constraint NOT NULL. Corrigido pulando o registro do evento nesse caso
-- específico — o registro pai inteiro está sendo excluído, então não há timeline para mostrar esse
-- evento de qualquer forma.

create or replace function public.log_lead_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from leads where id = new.lead_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'lead', new.lead_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from leads where id = old.lead_id;
  if org_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'lead', old.lead_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  end if;
  return old;
end;
$$;

create or replace function public.log_contact_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from contacts where id = new.contact_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'contact', new.contact_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from contacts where id = old.contact_id;
  if org_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'contact', old.contact_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  end if;
  return old;
end;
$$;

create or replace function public.log_company_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from companies where id = new.company_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'company', new.company_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from companies where id = old.company_id;
  if org_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'company', old.company_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  end if;
  return old;
end;
$$;
```

Aplicar com `npx supabase db reset` (roda todas as migrations do zero, incluindo esta).

- [ ] **Step 4: Rodar o teste de regressão**

Run: `npm run test -- tests/integration/delete-cascade-tags.test.ts`
Expected: PASS (3/3)

- [ ] **Step 5: Reverter `bulkDeleteWithClient` para a query única (o workaround não é mais necessário)**

Em `src/server/bulk-actions.ts`, substitua a versão de duas etapas por:

```ts
export async function bulkDeleteWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[]
) {
  const table = tableForEntity(entityType)
  const { error } = await supabase.from(table).delete().in('id', ids)
  if (error) throw new Error('Não foi possível excluir os registros selecionados.')
}
```

- [ ] **Step 6: Tornar deliberado o teste de bulk-delete com tag**

Em `tests/integration/bulk-actions.test.ts`, o teste `'exclui vários leads de uma vez'` hoje só
exercita o cenário de leads com tag anexada por acidente (o teste anterior deixa `lead_tags` sem
limpar). Adicione um comentário e uma chamada explícita de `bulkAddTagWithClient` logo antes do
delete, para que a cobertura não dependa da ordem dos testes:

```ts
  it('exclui vários leads de uma vez, mesmo com tags anexadas', async () => {
    // Regressão: cascade delete de lead_tags não pode violar activity_log.organization_id
    // (ver supabase/migrations/20260830140900_fix_tag_activity_cascade_delete.sql).
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    await bulkDeleteWithClient(clientA as never, 'lead', leadIds)
    const { data } = await clientA.from('leads').select('*').in('id', leadIds)
    expect(data).toEqual([])
  })
```

- [ ] **Step 7: Rodar toda a suíte de testes**

Run: `npm run test`
Expected: PASS — todos os testes, incluindo `bulk-actions.test.ts`, `delete-cascade-tags.test.ts`, e
todos os testes de schema/RLS das Tasks 1-9 que não devem ser afetados por esta mudança (o guard
`if org_id is not null` só muda comportamento no caminho de cascade, o caminho normal de
tag_added/tag_removed continua idêntico).

- [ ] **Step 8: Rodar `tsc --noEmit`**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: zero erros

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/20260830140900_fix_tag_activity_cascade_delete.sql src/server/bulk-actions.ts tests/integration/bulk-actions.test.ts tests/integration/delete-cascade-tags.test.ts
git commit -m "fix: trigger de activity_log nao falha mais ao excluir registro com tag anexada (cascade)"
```

---

## Task 16: Componente `<EntityTable>` (ordenar, mostrar/ocultar/reordenar/redimensionar coluna, seleção)

**Files:**
- Create: `src/components/entity-table/entity-table.tsx`
- Test: `tests/unit/entity-table.test.tsx`

**Interfaces:**
- Produces: `ColumnConfig`, `ColumnState`, `<EntityTable>`, `<ColumnManager>` — consumidos pelas
  Tasks 21/23/25 (listas de Leads/Contatos/Empresas).

**Nota de escopo:** "reordenar" e "redimensionar" coluna (seção 7) são resolvidos aqui via um painel
"Colunas" com botões mover-para-cima/mover-para-baixo e 3 larguras predefinidas (pequena/média/
grande) — não drag-and-drop livre nem redimensionamento em pixel por arraste. Entrega a mesma
capacidade funcional (o usuário reordena e redimensiona colunas) com uma implementação testável
sem lógica de arraste; se o resultado real parecer insuficiente, é uma extensão localizada neste
componente depois, não uma mudança de arquitetura.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/entity-table.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'

const columns: ColumnConfig[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'phone', label: 'Telefone' },
]

const rows = [
  { id: '1', name: 'Ana Silva', email: 'ana@teste.local', phone: '11999990001' },
  { id: '2', name: 'Bruno Costa', email: 'bruno@teste.local', phone: '11999990002' },
]

function defaultColumnState(): ColumnState {
  return { visible: ['name', 'email', 'phone'], order: ['name', 'email', 'phone'], widths: {} }
}

describe('EntityTable', () => {
  it('renderiza as linhas com as colunas visíveis, na ordem configurada', () => {
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
      />
    )

    expect(screen.getByText('Ana Silva')).toBeInTheDocument()
    expect(screen.getByText('bruno@teste.local')).toBeInTheDocument()
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['', 'Nome', 'E-mail', 'Telefone'])
  })

  it('clicar num cabeçalho ordenável chama onSortChange', async () => {
    const onSortChange = vi.fn()
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={onSortChange}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Nome' }))
    expect(onSortChange).toHaveBeenCalledWith({ field: 'name', direction: 'asc' })
  })

  it('selecionar uma linha chama onSelectionChange com o id', async () => {
    const onSelectionChange = vi.fn()
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={onSelectionChange}
      />
    )

    await userEvent.click(screen.getByRole('checkbox', { name: /selecionar ana silva/i }))
    expect(onSelectionChange).toHaveBeenCalledWith(['1'])
  })

  it('coluna oculta no columnState não aparece', () => {
    render(
      <EntityTable
        columns={columns}
        columnState={{ visible: ['name'], order: ['name', 'email', 'phone'], widths: {} }}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
      />
    )
    expect(screen.queryByText('E-mail')).not.toBeInTheDocument()
  })

  it('sem linhas, mostra o empty state fornecido', () => {
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={[]}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
        emptyState={<p>Nada por aqui ainda.</p>}
      />
    )
    expect(screen.getByText('Nada por aqui ainda.')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/entity-table.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/entity-table/entity-table.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, ArrowDown, ArrowUp } from 'lucide-react'
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/components/ui/popover'

export type ColumnConfig = {
  key: string
  label: string
  sortable?: boolean
  render?: (row: Record<string, unknown>) => React.ReactNode
}

export type ColumnWidth = 'sm' | 'md' | 'lg'

export type ColumnState = {
  visible: string[]
  order: string[]
  widths: Record<string, ColumnWidth>
}

export type SortState = { field: string; direction: 'asc' | 'desc' } | null

const WIDTH_CLASSES: Record<ColumnWidth, string> = { sm: 'w-24', md: 'w-40', lg: 'w-64' }

function orderedVisibleColumns(columns: ColumnConfig[], state: ColumnState): ColumnConfig[] {
  const byKey = new Map(columns.map((c) => [c.key, c]))
  return state.order.filter((key) => state.visible.includes(key)).map((key) => byKey.get(key)!).filter(Boolean)
}

export function ColumnManager({
  columns, columnState, onColumnStateChange,
}: {
  columns: ColumnConfig[]
  columnState: ColumnState
  onColumnStateChange: (state: ColumnState) => void
}) {
  function toggleVisible(key: string) {
    const visible = columnState.visible.includes(key)
      ? columnState.visible.filter((k) => k !== key)
      : [...columnState.visible, key]
    onColumnStateChange({ ...columnState, visible })
  }

  function move(key: string, direction: -1 | 1) {
    const order = [...columnState.order]
    const index = order.indexOf(key)
    const target = index + direction
    if (target < 0 || target >= order.length) return
    ;[order[index], order[target]] = [order[target], order[index]]
    onColumnStateChange({ ...columnState, order })
  }

  function setWidth(key: string, width: ColumnWidth) {
    onColumnStateChange({ ...columnState, widths: { ...columnState.widths, [key]: width } })
  }

  return (
    <Popover>
      <PopoverTrigger className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
        Colunas
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-1">
        {columnState.order.map((key) => {
          const column = columns.find((c) => c.key === key)
          if (!column) return null
          return (
            <div key={key} className="flex items-center justify-between gap-2 py-1 text-sm">
              <label className="flex flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={columnState.visible.includes(key)}
                  onChange={() => toggleVisible(key)}
                />
                {column.label}
              </label>
              <div className="flex items-center gap-1">
                <select
                  aria-label={`Largura de ${column.label}`}
                  value={columnState.widths[key] ?? 'md'}
                  onChange={(e) => setWidth(key, e.target.value as ColumnWidth)}
                  className="rounded border border-gray-200 text-xs"
                >
                  <option value="sm">Pequena</option>
                  <option value="md">Média</option>
                  <option value="lg">Grande</option>
                </select>
                <button type="button" aria-label={`Mover ${column.label} para cima`} onClick={() => move(key, -1)}>
                  <ChevronUp className="h-3 w-3 text-gray-400" />
                </button>
                <button type="button" aria-label={`Mover ${column.label} para baixo`} onClick={() => move(key, 1)}>
                  <ChevronDown className="h-3 w-3 text-gray-400" />
                </button>
              </div>
            </div>
          )
        })}
      </PopoverContent>
    </Popover>
  )
}

export function EntityTable({
  columns, columnState, onColumnStateChange, rows, getRowId, sort, onSortChange,
  selectedIds, onSelectionChange, emptyState,
}: {
  columns: ColumnConfig[]
  columnState: ColumnState
  onColumnStateChange: (state: ColumnState) => void
  rows: Record<string, unknown>[]
  getRowId: (row: Record<string, unknown>) => string
  sort: SortState
  onSortChange: (sort: { field: string; direction: 'asc' | 'desc' }) => void
  selectedIds: string[]
  onSelectionChange: (ids: string[]) => void
  emptyState?: React.ReactNode
}) {
  const visibleColumns = orderedVisibleColumns(columns, columnState)
  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.includes(getRowId(row)))

  function toggleSort(key: string) {
    const direction = sort?.field === key && sort.direction === 'asc' ? 'desc' : 'asc'
    onSortChange({ field: key, direction })
  }

  function toggleRow(id: string) {
    onSelectionChange(selectedIds.includes(id) ? selectedIds.filter((i) => i !== id) : [...selectedIds, id])
  }

  function toggleAll() {
    onSelectionChange(allSelected ? [] : rows.map(getRowId))
  }

  if (rows.length === 0 && emptyState) {
    return <div className="rounded-lg border border-dashed border-gray-200 p-12">{emptyState}</div>
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <div className="flex justify-end border-b border-gray-200 p-2">
        <ColumnManager columns={columns} columnState={columnState} onColumnStateChange={onColumnStateChange} />
      </div>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-500">
          <tr>
            <th scope="col" className="w-8 px-3 py-2">
              <input type="checkbox" aria-label="Selecionar todos" checked={allSelected} onChange={toggleAll} />
            </th>
            {visibleColumns.map((column) => (
              <th key={column.key} scope="col" className={`px-3 py-2 ${WIDTH_CLASSES[columnState.widths[column.key] ?? 'md']}`}>
                {column.sortable ? (
                  <button type="button" onClick={() => toggleSort(column.key)} className="flex items-center gap-1">
                    {column.label}
                    {sort?.field === column.key && (sort.direction === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                  </button>
                ) : (
                  column.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row) => {
            const id = getRowId(row)
            return (
              <tr key={id} className="hover:bg-gray-50">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    aria-label={`Selecionar ${row.name as string}`}
                    checked={selectedIds.includes(id)}
                    onChange={() => toggleRow(id)}
                  />
                </td>
                {visibleColumns.map((column) => (
                  <td key={column.key} className="px-3 py-2 text-gray-700">
                    {column.render ? column.render(row) : String(row[column.key] ?? '')}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/entity-table.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/entity-table/entity-table.tsx tests/unit/entity-table.test.tsx
git commit -m "feat: componente EntityTable generico (ordenar/colunas/selecao)"
```

---

## Task 17: Construtor de Filtros + (de)serialização em URL

**Files:**
- Create: `src/components/entity-table/filter-builder.tsx`
- Create: `src/lib/filter-state.ts`
- Test: `tests/unit/filter-builder.test.tsx`, `tests/unit/filter-state.test.ts`

**Interfaces:**
- Produces: `FilterState`, `FilterableField`, `<FilterBuilder>`, `encodeFilterState`,
  `decodeFilterState`, `applyFilterToQuery(query, state)` — consumidos pelas Tasks 21/23/25.

- [ ] **Step 1: Escrever os testes (falha primeiro)**

```ts
// tests/unit/filter-state.test.ts
import { describe, it, expect } from 'vitest'
import { encodeFilterState, decodeFilterState, type FilterState } from '@/lib/filter-state'

describe('encodeFilterState / decodeFilterState', () => {
  it('faz round-trip de um estado de filtro', () => {
    const state: FilterState = {
      combinator: 'and',
      conditions: [{ field: 'temperature', operator: 'eq', value: 'quente' }],
    }
    const encoded = encodeFilterState(state)
    expect(decodeFilterState(encoded)).toEqual(state)
  })

  it('retorna null para uma string inválida em vez de lançar erro', () => {
    expect(decodeFilterState('%%% não é json válido %%%')).toBeNull()
  })

  it('retorna null para undefined', () => {
    expect(decodeFilterState(undefined)).toBeNull()
  })
})
```

```tsx
// tests/unit/filter-builder.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FilterBuilder, type FilterableField } from '@/components/entity-table/filter-builder'

const fields: FilterableField[] = [
  { key: 'name', label: 'Nome', type: 'text' },
  { key: 'temperature', label: 'Temperatura', type: 'select', options: [
    { value: 'frio', label: 'Frio' }, { value: 'quente', label: 'Quente' },
  ] },
]

describe('FilterBuilder', () => {
  it('adiciona uma condição e chama onChange com o novo estado', async () => {
    const onChange = vi.fn()
    render(<FilterBuilder fields={fields} value={{ combinator: 'and', conditions: [] }} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: /adicionar condição/i }))
    expect(onChange).toHaveBeenCalledWith({
      combinator: 'and',
      conditions: [{ field: 'name', operator: 'eq', value: '' }],
    })
  })

  it('remove uma condição existente', async () => {
    const onChange = vi.fn()
    render(
      <FilterBuilder
        fields={fields}
        value={{ combinator: 'and', conditions: [{ field: 'name', operator: 'eq', value: 'Ana' }] }}
        onChange={onChange}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /remover condição/i }))
    expect(onChange).toHaveBeenCalledWith({ combinator: 'and', conditions: [] })
  })

  it('trocar o combinador chama onChange', async () => {
    const onChange = vi.fn()
    render(<FilterBuilder fields={fields} value={{ combinator: 'and', conditions: [] }} onChange={onChange} />)
    await userEvent.selectOptions(screen.getByLabelText(/combinar condições/i), 'or')
    expect(onChange).toHaveBeenCalledWith({ combinator: 'or', conditions: [] })
  })
})
```

- [ ] **Step 2: Confirmar que falham**

Run: `npm run test -- tests/unit/filter-state.test.ts tests/unit/filter-builder.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/lib/filter-state.ts`**

```ts
export type FilterCondition = { field: string; operator: string; value: unknown }
export type FilterState = { combinator: 'and' | 'or'; conditions: FilterCondition[] }

export function encodeFilterState(state: FilterState): string {
  return encodeURIComponent(JSON.stringify(state))
}

export function decodeFilterState(param: string | undefined | null): FilterState | null {
  if (!param) return null
  try {
    const parsed = JSON.parse(decodeURIComponent(param))
    if (
      parsed && typeof parsed === 'object' &&
      (parsed.combinator === 'and' || parsed.combinator === 'or') &&
      Array.isArray(parsed.conditions)
    ) {
      return parsed as FilterState
    }
    return null
  } catch {
    return null
  }
}

type PostgrestQueryLike = {
  eq: (col: string, v: unknown) => PostgrestQueryLike
  neq: (col: string, v: unknown) => PostgrestQueryLike
  gt: (col: string, v: unknown) => PostgrestQueryLike
  lt: (col: string, v: unknown) => PostgrestQueryLike
  ilike: (col: string, v: unknown) => PostgrestQueryLike
  or: (expr: string) => PostgrestQueryLike
}

const OPERATOR_TO_METHOD: Record<string, keyof Omit<PostgrestQueryLike, 'or'>> = {
  eq: 'eq', neq: 'neq', gt: 'gt', lt: 'lt', contains: 'ilike', before: 'lt', after: 'gt',
}

/** Valor real usado na query — `contains` vira um padrão `ilike` com curingas nas pontas. */
function filterValue(operator: string, value: unknown): unknown {
  return operator === 'contains' ? `%${value}%` : value
}

export function applyFilterToQuery<T extends PostgrestQueryLike>(query: T, state: FilterState | null): T {
  if (!state || state.conditions.length === 0) return query

  if (state.combinator === 'and') {
    return state.conditions.reduce((q, c) => {
      const method = OPERATOR_TO_METHOD[c.operator] ?? 'eq'
      return q[method](c.field, filterValue(c.operator, c.value)) as T
    }, query)
  }

  const expr = state.conditions
    .map((c) => `${c.field}.${OPERATOR_TO_METHOD[c.operator] ?? 'eq'}.${filterValue(c.operator, c.value)}`)
    .join(',')
  return query.or(expr) as T
}
```

- [ ] **Step 4: Rodar `filter-state.test.ts`**

Run: `npm run test -- tests/unit/filter-state.test.ts`
Expected: PASS

- [ ] **Step 5: Criar `src/components/entity-table/filter-builder.tsx`**

```tsx
'use client'

import type { FilterState, FilterCondition } from '@/lib/filter-state'

export type FilterableField = {
  key: string
  label: string
  type: 'text' | 'number' | 'select' | 'date'
  options?: { value: string; label: string }[]
}

const OPERATORS_BY_TYPE: Record<FilterableField['type'], { value: string; label: string }[]> = {
  text: [{ value: 'eq', label: 'é' }, { value: 'contains', label: 'contém' }],
  select: [{ value: 'eq', label: 'é' }, { value: 'neq', label: 'não é' }],
  number: [{ value: 'eq', label: '=' }, { value: 'gt', label: '>' }, { value: 'lt', label: '<' }],
  date: [{ value: 'after', label: 'depois de' }, { value: 'before', label: 'antes de' }],
}

export function FilterBuilder({
  fields, value, onChange,
}: {
  fields: FilterableField[]
  value: FilterState
  onChange: (state: FilterState) => void
}) {
  function updateCondition(index: number, patch: Partial<FilterCondition>) {
    const conditions = value.conditions.map((c, i) => (i === index ? { ...c, ...patch } : c))
    onChange({ ...value, conditions })
  }

  function addCondition() {
    const firstField = fields[0]
    onChange({
      ...value,
      conditions: [...value.conditions, { field: firstField.key, operator: OPERATORS_BY_TYPE[firstField.type][0].value, value: '' }],
    })
  }

  function removeCondition(index: number) {
    onChange({ ...value, conditions: value.conditions.filter((_, i) => i !== index) })
  }

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 p-3">
      {value.conditions.length > 1 && (
        <label className="flex items-center gap-2 text-xs text-gray-500">
          Combinar condições com
          <select
            aria-label="Combinar condições"
            value={value.combinator}
            onChange={(e) => onChange({ ...value, combinator: e.target.value as 'and' | 'or' })}
            className="rounded border border-gray-200 text-xs"
          >
            <option value="and">E (todas)</option>
            <option value="or">OU (qualquer uma)</option>
          </select>
        </label>
      )}

      {value.conditions.map((condition, index) => {
        const field = fields.find((f) => f.key === condition.field) ?? fields[0]
        return (
          <div key={index} className="flex items-center gap-2">
            <select
              aria-label="Campo"
              value={condition.field}
              onChange={(e) => {
                const nextField = fields.find((f) => f.key === e.target.value)!
                updateCondition(index, { field: nextField.key, operator: OPERATORS_BY_TYPE[nextField.type][0].value })
              }}
              className="rounded border border-gray-200 px-2 py-1 text-sm"
            >
              {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>

            <select
              aria-label="Operador"
              value={condition.operator}
              onChange={(e) => updateCondition(index, { operator: e.target.value })}
              className="rounded border border-gray-200 px-2 py-1 text-sm"
            >
              {OPERATORS_BY_TYPE[field.type].map((op) => <option key={op.value} value={op.value}>{op.label}</option>)}
            </select>

            {field.type === 'select' ? (
              <select
                aria-label="Valor"
                value={condition.value as string}
                onChange={(e) => updateCondition(index, { value: e.target.value })}
                className="rounded border border-gray-200 px-2 py-1 text-sm"
              >
                <option value="">Selecione...</option>
                {field.options?.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            ) : (
              <input
                aria-label="Valor"
                type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                value={condition.value as string}
                onChange={(e) => updateCondition(index, { value: e.target.value })}
                className="rounded border border-gray-200 px-2 py-1 text-sm"
              />
            )}

            <button type="button" aria-label="Remover condição" onClick={() => removeCondition(index)} className="text-xs text-gray-400 hover:text-danger-600">
              Remover
            </button>
          </div>
        )
      })}

      <button type="button" onClick={addCondition} className="text-xs font-medium text-accent hover:text-accent-hover">
        + Adicionar condição
      </button>
    </div>
  )
}
```

- [ ] **Step 6: Rodar `filter-builder.test.tsx`**

Run: `npm run test -- tests/unit/filter-builder.test.tsx`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/lib/filter-state.ts src/components/entity-table/filter-builder.tsx tests/unit/filter-state.test.ts tests/unit/filter-builder.test.tsx
git commit -m "feat: construtor de filtros e serializacao em URL"
```

---

## Task 18: Renderizador de Custom Field (os 11 tipos)

**Files:**
- Create: `src/components/custom-fields/custom-field-input.tsx`
- Test: `tests/unit/custom-field-input.test.tsx`

**Interfaces:**
- Consumes: `CustomFieldDefinitionInput`'s shape de tipo (Task 12/5).
- Produces: `<CustomFieldInput>` — consumido pelas Tasks 21-25 (formulários de criar/editar) e
  Task 26 (painel lateral da página 360º).

- [ ] **Step 1: Escrever o teste (falha primeiro, cobrindo uma amostra representativa dos tipos)**

```tsx
// tests/unit/custom-field-input.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CustomFieldInput, type CustomFieldDefinitionLike } from '@/components/custom-fields/custom-field-input'

function def(overrides: Partial<CustomFieldDefinitionLike>): CustomFieldDefinitionLike {
  return { name: 'Campo', field_type: 'text', options: null, required: false, ...overrides }
}

describe('CustomFieldInput', () => {
  it('tipo text: digitar chama onChange com string', async () => {
    const onChange = vi.fn()
    render(<CustomFieldInput definition={def({ field_type: 'text' })} value="" onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Campo'), 'a')
    expect(onChange).toHaveBeenCalledWith('a')
  })

  it('tipo number: digitar chama onChange com número', async () => {
    const onChange = vi.fn()
    render(<CustomFieldInput definition={def({ field_type: 'number' })} value={null} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Campo'), '5')
    expect(onChange).toHaveBeenCalledWith(5)
  })

  it('tipo checkbox: marcar chama onChange com true', async () => {
    const onChange = vi.fn()
    render(<CustomFieldInput definition={def({ field_type: 'checkbox' })} value={false} onChange={onChange} />)
    await userEvent.click(screen.getByLabelText('Campo'))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('tipo select: escolher opção chama onChange com o valor', async () => {
    const onChange = vi.fn()
    render(
      <CustomFieldInput
        definition={def({ field_type: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] })}
        value=""
        onChange={onChange}
      />
    )
    await userEvent.selectOptions(screen.getByLabelText('Campo'), 'b')
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('tipo multiselect: marcar uma opção adiciona ao array', async () => {
    const onChange = vi.fn()
    render(
      <CustomFieldInput
        definition={def({ field_type: 'multiselect', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] })}
        value={['a']}
        onChange={onChange}
      />
    )
    await userEvent.click(screen.getByLabelText('B'))
    expect(onChange).toHaveBeenCalledWith(['a', 'b'])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/custom-field-input.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/custom-fields/custom-field-input.tsx`**

```tsx
'use client'

export type CustomFieldDefinitionLike = {
  name: string
  field_type: 'text' | 'textarea' | 'number' | 'currency' | 'date' | 'datetime' | 'checkbox' | 'select' | 'multiselect' | 'phone' | 'email' | 'url'
  options: { value: string; label: string }[] | null
  required: boolean
}

const INPUT_CLASS = 'w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm'

export function CustomFieldInput({
  definition, value, onChange,
}: {
  definition: CustomFieldDefinitionLike
  value: unknown
  onChange: (value: unknown) => void
}) {
  const { field_type, name, options, required } = definition

  if (field_type === 'textarea') {
    return (
      <textarea
        id={name} aria-label={name} required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  if (field_type === 'number' || field_type === 'currency') {
    return (
      <input
        id={name} aria-label={name} type="number" required={required} className={INPUT_CLASS}
        value={value === null || value === undefined ? '' : (value as number)}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    )
  }

  if (field_type === 'date') {
    return (
      <input
        id={name} aria-label={name} type="date" required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  if (field_type === 'datetime') {
    return (
      <input
        id={name} aria-label={name} type="datetime-local" required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  if (field_type === 'checkbox') {
    return (
      <input
        id={name} aria-label={name} type="checkbox" checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
      />
    )
  }

  if (field_type === 'select') {
    return (
      <select
        id={name} aria-label={name} required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Selecione...</option>
        {options?.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
      </select>
    )
  }

  if (field_type === 'multiselect') {
    const selected = Array.isArray(value) ? (value as string[]) : []
    return (
      <fieldset className="space-y-1">
        <legend className="sr-only">{name}</legend>
        {options?.map((opt) => (
          <label key={opt.value} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox" aria-label={opt.label}
              checked={selected.includes(opt.value)}
              onChange={() => onChange(
                selected.includes(opt.value) ? selected.filter((v) => v !== opt.value) : [...selected, opt.value]
              )}
            />
            {opt.label}
          </label>
        ))}
      </fieldset>
    )
  }

  // text, phone, email, url
  const htmlType = field_type === 'email' ? 'email' : field_type === 'url' ? 'url' : field_type === 'phone' ? 'tel' : 'text'
  return (
    <input
      id={name} aria-label={name} type={htmlType} required={required} className={INPUT_CLASS}
      value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
    />
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/custom-field-input.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/custom-fields/custom-field-input.tsx tests/unit/custom-field-input.test.tsx
git commit -m "feat: renderizador de custom field para os 11 tipos"
```

---

## Task 19: Componente Seletor de Tags

**Files:**
- Create: `src/components/tags/tag-picker.tsx`
- Test: `tests/unit/tag-picker.test.tsx`

**Interfaces:**
- Produces: `<TagPicker>` — consumido pelas Tasks 21/23/25 (linhas da lista) e Task 22/24 (página
  360º).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/tag-picker.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TagPicker } from '@/components/tags/tag-picker'

const availableTags = [
  { id: 't1', name: 'Quente', color: '#b45309' },
  { id: 't2', name: 'VIP', color: '#0f766e' },
]

describe('TagPicker', () => {
  it('mostra as tags anexadas como pills', () => {
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={['t1']}
        onAttach={vi.fn()}
        onDetach={vi.fn()}
        onCreateTag={vi.fn()}
      />
    )
    expect(screen.getByText('Quente')).toBeInTheDocument()
    expect(screen.queryByText('VIP')).not.toBeInTheDocument()
  })

  it('remover uma pill chama onDetach', async () => {
    const onDetach = vi.fn()
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={['t1']}
        onAttach={vi.fn()}
        onDetach={onDetach}
        onCreateTag={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /remover tag quente/i }))
    expect(onDetach).toHaveBeenCalledWith('t1')
  })

  it('abrir o popover e clicar numa tag disponível chama onAttach', async () => {
    const onAttach = vi.fn()
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={[]}
        onAttach={onAttach}
        onDetach={vi.fn()}
        onCreateTag={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /adicionar tag/i }))
    await userEvent.click(screen.getByRole('option', { name: 'VIP' }))
    expect(onAttach).toHaveBeenCalledWith('t2')
  })

  it('digitar um nome sem correspondência oferece criar tag nova', async () => {
    const onCreateTag = vi.fn().mockResolvedValue({ id: 't3', name: 'Novo Lote', color: '#0f766e' })
    const onAttach = vi.fn()
    render(
      <TagPicker
        availableTags={availableTags}
        attachedTagIds={[]}
        onAttach={onAttach}
        onDetach={vi.fn()}
        onCreateTag={onCreateTag}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /adicionar tag/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar tag...'), 'Novo Lote')
    await userEvent.click(screen.getByRole('option', { name: /criar tag "novo lote"/i }))
    expect(onCreateTag).toHaveBeenCalledWith('Novo Lote')
    expect(onAttach).toHaveBeenCalledWith('t3')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/tag-picker.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/tags/tag-picker.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

type Tag = { id: string; name: string; color: string }

export function TagPicker({
  availableTags, attachedTagIds, onAttach, onDetach, onCreateTag,
}: {
  availableTags: Tag[]
  attachedTagIds: string[]
  onAttach: (tagId: string) => void
  onDetach: (tagId: string) => void
  onCreateTag: (name: string) => Promise<Tag>
}) {
  const [query, setQuery] = useState('')
  const attached = availableTags.filter((t) => attachedTagIds.includes(t.id))
  const matches = availableTags.filter(
    (t) => !attachedTagIds.includes(t.id) && t.name.toLowerCase().includes(query.toLowerCase())
  )
  const exactMatch = availableTags.some((t) => t.name.toLowerCase() === query.trim().toLowerCase())

  async function handleCreate() {
    const name = query.trim()
    if (!name) return
    const tag = await onCreateTag(name)
    onAttach(tag.id)
    setQuery('')
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {attached.map((tag) => (
        <span
          key={tag.id}
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-white"
          style={{ backgroundColor: tag.color }}
        >
          {tag.name}
          <button type="button" aria-label={`Remover tag ${tag.name}`} onClick={() => onDetach(tag.id)}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}

      <Popover>
        <PopoverTrigger aria-label="Adicionar tag" className="rounded-full border border-dashed border-gray-300 px-2 py-0.5 text-xs text-gray-500 hover:bg-gray-50">
          + Tag
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ou criar tag..."
            className="mb-2 w-full rounded-md border border-gray-200 px-2 py-1 text-sm"
          />
          <ul role="listbox" className="max-h-48 space-y-1 overflow-y-auto">
            {matches.map((tag) => (
              <li key={tag.id}>
                <button
                  type="button" role="option" aria-selected="false"
                  onClick={() => onAttach(tag.id)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-gray-50"
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.color }} />
                  {tag.name}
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
                  Criar tag &quot;{query.trim()}&quot;
                </button>
              </li>
            )}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/tag-picker.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/tags/tag-picker.tsx tests/unit/tag-picker.test.tsx
git commit -m "feat: componente seletor de tags"
```

---

## Task 20: Barra de Bulk Actions (seção 72)

**Files:**
- Create: `src/components/entity-table/bulk-action-bar.tsx`
- Test: `tests/unit/bulk-action-bar.test.tsx`

**Interfaces:**
- Produces: `<BulkActionBar>` — consumido pelas Tasks 21/23/25.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/bulk-action-bar.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'

const owners = [{ id: 'u1', name: 'Ana' }, { id: 'u2', name: 'Bruno' }]
const tags = [{ id: 't1', name: 'Quente', color: '#b45309' }]

describe('BulkActionBar', () => {
  it('mostra a quantidade selecionada', () => {
    render(
      <BulkActionBar
        count={3} owners={owners} tags={tags}
        onUpdateOwner={vi.fn()} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={vi.fn()} onClearSelection={vi.fn()}
      />
    )
    expect(screen.getByText(/3 selecionados/i)).toBeInTheDocument()
  })

  it('trocar o responsável chama onUpdateOwner', async () => {
    const onUpdateOwner = vi.fn()
    render(
      <BulkActionBar
        count={2} owners={owners} tags={tags}
        onUpdateOwner={onUpdateOwner} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={vi.fn()} onClearSelection={vi.fn()}
      />
    )
    await userEvent.selectOptions(screen.getByLabelText(/trocar responsável/i), 'u2')
    expect(onUpdateOwner).toHaveBeenCalledWith('u2')
  })

  it('excluir pede confirmação antes de chamar onDelete', async () => {
    const onDelete = vi.fn()
    render(
      <BulkActionBar
        count={2} owners={owners} tags={tags}
        onUpdateOwner={vi.fn()} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={onDelete} onClearSelection={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /excluir/i }))
    expect(onDelete).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: /confirmar exclusão/i }))
    expect(onDelete).toHaveBeenCalled()
  })

  it('limpar seleção chama onClearSelection', async () => {
    const onClearSelection = vi.fn()
    render(
      <BulkActionBar
        count={2} owners={owners} tags={tags}
        onUpdateOwner={vi.fn()} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={vi.fn()} onClearSelection={onClearSelection}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /limpar seleção/i }))
    expect(onClearSelection).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/bulk-action-bar.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/entity-table/bulk-action-bar.tsx`**

```tsx
'use client'

import { useState } from 'react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'

type Owner = { id: string; name: string }
type Tag = { id: string; name: string; color: string }

export function BulkActionBar({
  count, owners, tags, onUpdateOwner, onAddTag, onRemoveTag, onDelete, onClearSelection,
}: {
  count: number
  owners: Owner[]
  tags: Tag[]
  onUpdateOwner: (ownerId: string) => void
  onAddTag: (tagId: string) => void
  onRemoveTag: (tagId: string) => void
  onDelete: () => void
  onClearSelection: () => void
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)

  return (
    <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm shadow-sm">
      <span className="font-medium text-gray-700">{count} selecionados</span>

      <label className="flex items-center gap-1 text-gray-500">
        Responsável
        <select
          aria-label="Trocar responsável"
          defaultValue=""
          onChange={(e) => e.target.value && onUpdateOwner(e.target.value)}
          className="rounded border border-gray-200 px-1 py-0.5 text-xs"
        >
          <option value="" disabled>Selecionar...</option>
          {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>

      <label className="flex items-center gap-1 text-gray-500">
        + Tag
        <select
          aria-label="Adicionar tag"
          defaultValue=""
          onChange={(e) => e.target.value && onAddTag(e.target.value)}
          className="rounded border border-gray-200 px-1 py-0.5 text-xs"
        >
          <option value="" disabled>Selecionar...</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>

      <label className="flex items-center gap-1 text-gray-500">
        - Tag
        <select
          aria-label="Remover tag"
          defaultValue=""
          onChange={(e) => e.target.value && onRemoveTag(e.target.value)}
          className="rounded border border-gray-200 px-1 py-0.5 text-xs"
        >
          <option value="" disabled>Selecionar...</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>

      <button type="button" onClick={() => setConfirmOpen(true)} className="text-danger-600 hover:underline">
        Excluir
      </button>

      <button type="button" onClick={onClearSelection} className="ml-auto text-gray-400 hover:text-gray-600">
        Limpar seleção
      </button>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {count} registros?</DialogTitle>
            <DialogDescription>Esta ação não pode ser desfeita.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => { setConfirmOpen(false); onDelete() }}
              className="rounded-md bg-danger-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-danger-700"
            >
              Confirmar exclusão
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/bulk-action-bar.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/entity-table/bulk-action-bar.tsx tests/unit/bulk-action-bar.test.tsx
git commit -m "feat: barra de bulk actions"
```

---

## Task 21: Página de Lista de Leads (`/leads`) + drawer de criação + duplicidade

**Files:**
- Create: `src/app/(app)/leads/leads-list-client.tsx`
- Modify: `src/app/(app)/leads/page.tsx` (troca o placeholder por dados reais)
- Test: `tests/unit/leads-list-client.test.tsx`

**Interfaces:**
- Consumes: `<EntityTable>`/`<ColumnManager>` (Task 16), `<FilterBuilder>`/`filter-state` (Task 17),
  `<TagPicker>` (Task 19), `<BulkActionBar>` (Task 20), `createLead`/`checkDuplicates` (Task 10),
  `attachTag`/`detachTag`/`createTag` (Task 11), `bulkUpdateOwner`/`bulkAddTag`/`bulkRemoveTag`/
  `bulkDelete` (Task 15), `createSavedView` (Task 14).
- Produces: rota `/leads` funcional — a primeira lista real do CRM.

**Nota:** o Server Component (`page.tsx`) busca dados e não tem teste dedicado (mesmo padrão da
Fase 0: páginas Server Component que só buscam e passam dados não ganham teste próprio — a prova
de ponta a ponta fica para o e2e da Task 29). O componente client (`LeadsListClient`) concentra
toda a interatividade e é testado com as actions mockadas, mesmo padrão de
`tests/unit/invite-member-form.test.tsx` da Fase 0.

- [ ] **Step 1: Escrever o teste do client component (falha primeiro)**

```tsx
// tests/unit/leads-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LeadsListClient } from '@/app/(app)/leads/leads-list-client'

const createLead = vi.fn()
const checkDuplicates = vi.fn()
vi.mock('@/server/leads.actions', () => ({
  createLead: (...args: unknown[]) => createLead(...args),
  checkDuplicates: (...args: unknown[]) => checkDuplicates(...args),
}))
vi.mock('@/server/tags.actions', () => ({
  createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn(),
}))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
vi.mock('@/server/saved-views.actions', () => ({ createSavedView: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  leads: [{ id: 'lead-1', name: 'Maria Souza', email: 'maria@teste.local', phone: '11999990000', status: 'novo', temperature: 'morno', owner_id: null, tags: [] }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('LeadsListClient', () => {
  it('renderiza os leads recebidos', () => {
    render(<LeadsListClient {...baseProps} />)
    expect(screen.getByText('Maria Souza')).toBeInTheDocument()
  })

  it('criar um lead sem duplicidade chama createLead e fecha o drawer', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createLead.mockResolvedValue({ ok: true, data: { id: 'lead-2', name: 'Novo Lead' } })

    render(<LeadsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo lead/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Novo Lead')
    await userEvent.click(screen.getByRole('button', { name: /^criar lead$/i }))

    await waitFor(() => expect(createLead).toHaveBeenCalledWith('org-1', expect.objectContaining({ name: 'Novo Lead' })))
  })

  it('criar um lead com e-mail duplicado mostra aviso não-bloqueante', async () => {
    checkDuplicates.mockResolvedValue({
      ok: true, data: [{ type: 'lead', id: 'lead-existente', name: 'Lead Existente' }],
    })

    render(<LeadsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo lead/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Outro Lead')
    await userEvent.type(screen.getByLabelText('E-mail'), 'duplicado@teste.local')
    await userEvent.tab()

    expect(await screen.findByText(/já existe um registro com este e-mail ou telefone/i)).toBeInTheDocument()
    expect(screen.getByText('Lead Existente')).toBeInTheDocument()
    // o aviso não bloqueia: o botão de criar continua habilitado
    expect(screen.getByRole('button', { name: /^criar lead$/i })).toBeEnabled()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/leads-list-client.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/app/(app)/leads/leads-list-client.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { FilterBuilder, type FilterableField } from '@/components/entity-table/filter-builder'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { createLead, checkDuplicates } from '@/server/leads.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'
import { createSavedView } from '@/server/saved-views.actions'
import { encodeFilterState, type FilterState } from '@/lib/filter-state'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Lead = {
  id: string; name: string; email: string | null; phone: string | null
  status: string; temperature: string; owner_id: string | null; tags: Tag[]
}
type SavedView = { id: string; name: string; filters: FilterState; columns: ColumnState; sort: { field: string; direction: 'asc' | 'desc' } }

const BASE_COLUMNS: Omit<ColumnConfig, 'render'>[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'phone', label: 'Telefone' },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'temperature', label: 'Temperatura', sortable: true },
  { key: 'tags', label: 'Tags' },
]

const FILTERABLE_FIELDS: FilterableField[] = [
  { key: 'name', label: 'Nome', type: 'text' },
  { key: 'email', label: 'E-mail', type: 'text' },
  {
    key: 'temperature', label: 'Temperatura', type: 'select',
    options: [{ value: 'frio', label: 'Frio' }, { value: 'morno', label: 'Morno' }, { value: 'quente', label: 'Quente' }],
  },
  {
    key: 'status', label: 'Status', type: 'select',
    options: [
      { value: 'novo', label: 'Novo' }, { value: 'contatado', label: 'Contatado' },
      { value: 'qualificado', label: 'Qualificado' }, { value: 'descartado', label: 'Descartado' },
    ],
  },
]

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['name', 'email', 'phone', 'status', 'temperature', 'tags'],
  order: ['name', 'email', 'phone', 'status', 'temperature', 'tags'],
  widths: {},
}

export function LeadsListClient({
  organizationId, currentUserId, leads, tags, owners, savedViews, initialFilter, initialSort,
}: {
  organizationId: string
  currentUserId: string
  leads: Lead[]
  tags: Tag[]
  owners: Owner[]
  savedViews: SavedView[]
  initialFilter: FilterState | null
  initialSort: { field: string; direction: 'asc' | 'desc' }
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  const [columnState, setColumnState] = useState<ColumnState>(DEFAULT_COLUMN_STATE)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [filter, setFilter] = useState<FilterState>(initialFilter ?? { combinator: 'and', conditions: [] })
  const [showFilters, setShowFilters] = useState(false)

  const [drawerOpen, setDrawerOpen] = useState(searchParams.get('new') === '1')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [duplicates, setDuplicates] = useState<{ type: string; id: string; name: string }[]>([])
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')

  function applyFilter(nextFilter: FilterState) {
    setFilter(nextFilter)
    const params = new URLSearchParams(searchParams.toString())
    params.set('filter', encodeFilterState(nextFilter))
    router.push(`/leads?${params.toString()}`)
  }

  function handleSortChange(sort: { field: string; direction: 'asc' | 'desc' }) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('sort', `${sort.field}:${sort.direction}`)
    router.push(`/leads?${params.toString()}`)
  }

  async function handleCheckDuplicates(nextEmail: string, nextPhone: string) {
    if (!nextEmail && !nextPhone) {
      setDuplicates([])
      return
    }
    const result = await checkDuplicates(organizationId, { email: nextEmail || undefined, phone: nextPhone || undefined })
    if (result.ok) setDuplicates(result.data)
  }

  function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    startTransition(async () => {
      const result = await createLead(organizationId, { name, email: email || undefined, phone: phone || undefined })
      if (!result.ok) {
        setFormError(result.message)
        return
      }
      setDrawerOpen(false)
      setName(''); setEmail(''); setPhone(''); setDuplicates([])
      router.refresh()
    })
  }

  async function handleAttachTag(leadId: string, tagId: string) {
    const result = await attachTag('lead', leadId, tagId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleDetachTag(leadId: string, tagId: string) {
    const result = await detachTag('lead', leadId, tagId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleCreateTag(name: string) {
    const result = await createTag(organizationId, name)
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return result.data
  }

  async function handleSaveView() {
    const viewName = window.prompt('Nome da view')
    if (!viewName) return
    const result = await createSavedView(organizationId, currentUserId, 'lead', viewName, { filters: filter, columns: columnState, sort: initialSort })
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  const columns: ColumnConfig[] = BASE_COLUMNS.map((column) => {
    if (column.key === 'name') {
      return {
        ...column,
        render: (row) => (
          <Link href={`/leads/${row.id}`} className="font-medium text-gray-900 hover:underline">
            {row.name as string}
          </Link>
        ),
      }
    }
    if (column.key === 'tags') {
      return {
        ...column,
        render: (row) => (
          <TagPicker
            availableTags={tags}
            attachedTagIds={(row.tags as Tag[]).map((t) => t.id)}
            onAttach={(tagId) => handleAttachTag(row.id as string, tagId)}
            onDetach={(tagId) => handleDetachTag(row.id as string, tagId)}
            onCreateTag={handleCreateTag}
          />
        ),
      }
    }
    return column
  })

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Leads</h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Filtros
          </button>
          <button type="button" onClick={handleSaveView} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Salvar view
          </button>
          <button
            type="button" onClick={() => setDrawerOpen(true)}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover"
          >
            Novo lead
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
            const result = await bulkUpdateOwner('lead', selectedIds, ownerId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onAddTag={(tagId) => startTransition(async () => {
            const result = await bulkAddTag('lead', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onRemoveTag={(tagId) => startTransition(async () => {
            const result = await bulkRemoveTag('lead', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onDelete={() => startTransition(async () => {
            const result = await bulkDelete('lead', selectedIds)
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
        rows={leads}
        getRowId={(row) => row.id as string}
        sort={initialSort}
        onSortChange={handleSortChange}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyState={<p className="text-sm text-gray-500">Você ainda não tem leads. Crie o primeiro para começar.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo lead</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="lead-name" className="mb-1 block text-xs text-gray-500">Nome</label>
              <input id="lead-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="lead-email" className="mb-1 block text-xs text-gray-500">E-mail</label>
              <input
                id="lead-email" type="email" value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => handleCheckDuplicates(email, phone)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="lead-phone" className="mb-1 block text-xs text-gray-500">Telefone</label>
              <input
                id="lead-phone" value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => handleCheckDuplicates(email, phone)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>

            {duplicates.length > 0 && (
              <p className="text-xs text-amber-700">
                Já existe um registro com este e-mail ou telefone: {duplicates.map((d) => d.name).join(', ')}
              </p>
            )}
            {formError && <p className="text-xs text-danger-600">{formError}</p>}

            <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar lead'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/leads-list-client.test.tsx`
Expected: PASS

- [ ] **Step 5: Substituir `src/app/(app)/leads/page.tsx`**

```tsx
import { createClient } from '@/lib/supabase/server'
import { decodeFilterState, applyFilterToQuery } from '@/lib/filter-state'
import { LeadsListClient } from './leads-list-client'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships')
    .select('organization_id')
    .eq('user_id', user!.id)
    .order('created_at')
    .limit(1)
    .maybeSingle()

  const organizationId = membership!.organization_id
  const filterState = decodeFilterState(params.filter)
  const [sortField, sortDir] = (params.sort ?? 'created_at:desc').split(':') as [string, 'asc' | 'desc']

  let query = supabase
    .from('leads')
    .select('*, lead_tags(tag_id, tags(id, name, color))')
    .eq('organization_id', organizationId)
  query = applyFilterToQuery(query as never, filterState) as typeof query
  const { data: leadsRaw } = await query.order(sortField, { ascending: sortDir === 'asc' })

  const leads = (leadsRaw ?? []).map((lead) => ({
    ...lead,
    tags: (lead.lead_tags ?? []).map((lt: { tags: { id: string; name: string; color: string } }) => lt.tags),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships')
    .select('user_id, profiles(id, full_name, email)')
    .eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })
  const { data: savedViews } = await supabase
    .from('saved_views').select('*').eq('owner_id', user!.id).eq('entity_type', 'lead').order('created_at')

  return (
    <LeadsListClient
      organizationId={organizationId}
      currentUserId={user!.id}
      leads={leads as never}
      tags={tags ?? []}
      owners={owners}
      savedViews={(savedViews ?? []) as never}
      initialFilter={filterState}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add src/app/\(app\)/leads/leads-list-client.tsx "src/app/(app)/leads/page.tsx" tests/unit/leads-list-client.test.tsx
git commit -m "feat: pagina de lista de leads funcional"
```

---

## Task 22: Componente `<Timeline>` (activity_log + notes intercalados) — seção 11

**Files:**
- Create: `src/components/timeline/timeline.tsx`
- Test: `tests/unit/timeline.test.tsx`

**Interfaces:**
- Produces: `<Timeline>` — consumido pelas Tasks 24/26 (páginas 360º de Lead e Contato).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/timeline.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Timeline } from '@/components/timeline/timeline'

const activityLog = [
  { id: 'a1', event_type: 'created', payload: {}, created_at: '2026-08-01T10:00:00Z' },
  { id: 'a2', event_type: 'status_changed', payload: { old_value: 'novo', new_value: 'contatado' }, created_at: '2026-08-03T10:00:00Z' },
]

const notes = [
  { id: 'n1', content: 'Ligou, vai avaliar.', author_name: 'Ana', pinned: false, created_at: '2026-08-02T10:00:00Z' },
]

describe('Timeline', () => {
  it('intercala eventos e notas em ordem cronológica decrescente', () => {
    render(<Timeline activityLog={activityLog} notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('mudou o status')
    expect(items[1]).toHaveTextContent('Ligou, vai avaliar.')
    expect(items[2]).toHaveTextContent('criado')
  })

  it('adicionar uma nota chama onAddNote e limpa o campo', async () => {
    const onAddNote = vi.fn().mockResolvedValue(undefined)
    render(<Timeline activityLog={[]} notes={[]} onAddNote={onAddNote} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Nova nota'), 'Anotação de teste')
    await userEvent.click(screen.getByRole('button', { name: /adicionar nota/i }))
    expect(onAddNote).toHaveBeenCalledWith('Anotação de teste')
  })

  it('excluir uma nota chama onDeleteNote com o id', async () => {
    const onDeleteNote = vi.fn()
    render(<Timeline activityLog={[]} notes={notes} onAddNote={vi.fn()} onDeleteNote={onDeleteNote} onTogglePin={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir nota/i }))
    expect(onDeleteNote).toHaveBeenCalledWith('n1')
  })

  it('fixar uma nota chama onTogglePin com true', async () => {
    const onTogglePin = vi.fn()
    render(<Timeline activityLog={[]} notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={onTogglePin} />)
    await userEvent.click(screen.getByRole('button', { name: /fixar nota/i }))
    expect(onTogglePin).toHaveBeenCalledWith('n1', true)
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/timeline.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/timeline/timeline.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { Pin, Trash2 } from 'lucide-react'

type ActivityItem = { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }
type NoteItem = { id: string; content: string; author_name: string; pinned: boolean; created_at: string }

function describeActivity(item: ActivityItem): string {
  switch (item.event_type) {
    case 'created': return 'Registro criado'
    case 'owner_changed': return 'Responsável alterado'
    case 'status_changed': return `Registro mudou o status de "${item.payload.old_value}" para "${item.payload.new_value}"`
    case 'tag_added': return 'Tag adicionada'
    case 'tag_removed': return 'Tag removida'
    case 'converted': return 'Convertido em contato'
    case 'field_changed': return 'Campo atualizado'
    default: return 'Atividade registrada'
  }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function Timeline({
  activityLog, notes, onAddNote, onDeleteNote, onTogglePin,
}: {
  activityLog: ActivityItem[]
  notes: NoteItem[]
  onAddNote: (content: string) => Promise<void>
  onDeleteNote: (noteId: string) => void
  onTogglePin: (noteId: string, pinned: boolean) => void
}) {
  const [draft, setDraft] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const merged = [
    ...activityLog.map((a) => ({ kind: 'activity' as const, timestamp: a.created_at, data: a })),
    ...notes.map((n) => ({ kind: 'note' as const, timestamp: n.created_at, data: n })),
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!draft.trim()) return
    setIsSubmitting(true)
    await onAddNote(draft.trim())
    setDraft('')
    setIsSubmitting(false)
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className="space-y-2">
        <label htmlFor="new-note" className="text-xs text-gray-500">Nova nota</label>
        <textarea
          id="new-note" value={draft} onChange={(e) => setDraft(e.target.value)}
          className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" rows={2}
        />
        <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
          {isSubmitting ? 'Adicionando...' : 'Adicionar nota'}
        </button>
      </form>

      <ul className="space-y-3">
        {merged.map((item) => (
          <li key={`${item.kind}-${item.data.id}`} className="rounded-lg border border-gray-100 p-3 text-sm">
            <div className="mb-1 text-xs text-gray-400">{formatDate(item.timestamp)}</div>
            {item.kind === 'activity' ? (
              <p className="text-gray-600">{describeActivity(item.data)}</p>
            ) : (
              <div>
                <p className="text-gray-800">{item.data.content}</p>
                <div className="mt-1 flex items-center gap-3 text-xs text-gray-400">
                  <span>{item.data.author_name}</span>
                  <button type="button" aria-label="Fixar nota" onClick={() => onTogglePin(item.data.id, !item.data.pinned)}>
                    <Pin className={`h-3 w-3 ${item.data.pinned ? 'fill-accent text-accent' : ''}`} />
                  </button>
                  <button type="button" aria-label="Excluir nota" onClick={() => onDeleteNote(item.data.id)}>
                    <Trash2 className="h-3 w-3 hover:text-danger-600" />
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/timeline.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/timeline/timeline.tsx tests/unit/timeline.test.tsx
git commit -m "feat: componente Timeline (activity_log + notas intercalados)"
```

---

## Task 23: Componente `<CustomFieldsPanel>` (painel lateral da página 360º)

**Files:**
- Create: `src/components/custom-fields/custom-fields-panel.tsx`
- Test: `tests/unit/custom-fields-panel.test.tsx`

**Interfaces:**
- Consumes: `<CustomFieldInput>` (Task 18).
- Produces: `<CustomFieldsPanel>` — consumido pelas Tasks 24/26.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/custom-fields-panel.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'

const definitions = [
  { id: 'def-1', name: 'Orçamento', field_type: 'currency' as const, options: null, required: false },
  { id: 'def-2', name: 'Segmento', field_type: 'text' as const, options: null, required: false },
]

const values = [{ definition_id: 'def-2', value: 'Varejo' }]

describe('CustomFieldsPanel', () => {
  it('mostra o valor atual de cada campo', () => {
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={vi.fn()} />)
    expect(screen.getByLabelText('Segmento')).toHaveValue('Varejo')
  })

  it('editar um campo chama onSave com o id da definição e o novo valor', async () => {
    const onSave = vi.fn()
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={onSave} />)
    await userEvent.type(screen.getByLabelText('Segmento'), '!')
    expect(onSave).toHaveBeenCalledWith('def-2', 'Varejo!')
  })

  it('sem definições, mostra mensagem de vazio', () => {
    render(<CustomFieldsPanel definitions={[]} values={[]} onSave={vi.fn()} />)
    expect(screen.getByText(/nenhum campo personalizado configurado/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/custom-fields-panel.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/custom-fields/custom-fields-panel.tsx`**

```tsx
'use client'

import { CustomFieldInput, type CustomFieldDefinitionLike } from './custom-field-input'

type Definition = CustomFieldDefinitionLike & { id: string }
type ValueRow = { definition_id: string; value: unknown }

export function CustomFieldsPanel({
  definitions, values, onSave,
}: {
  definitions: Definition[]
  values: ValueRow[]
  onSave: (definitionId: string, value: unknown) => void
}) {
  if (definitions.length === 0) {
    return <p className="text-sm text-gray-400">Nenhum campo personalizado configurado.</p>
  }

  return (
    <div className="space-y-3">
      {definitions.map((definition) => {
        const currentValue = values.find((v) => v.definition_id === definition.id)?.value ?? null
        return (
          <div key={definition.id}>
            <label htmlFor={definition.name} className="mb-1 block text-xs text-gray-500">
              {definition.name}{definition.required && ' *'}
            </label>
            <CustomFieldInput
              definition={definition}
              value={currentValue}
              onChange={(value) => onSave(definition.id, value)}
            />
          </div>
        )
      })}
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/custom-fields-panel.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/custom-fields/custom-fields-panel.tsx tests/unit/custom-fields-panel.test.tsx
git commit -m "feat: painel de custom fields para a pagina 360"
```

---

## Task 24: Página 360º do Lead (`/leads/[id]`) + conversão em Contato

**Files:**
- Modify: `src/server/leads.actions.ts` (adiciona `convertLeadToContact`)
- Create: `src/app/(app)/leads/[id]/page.tsx`
- Create: `src/app/(app)/leads/[id]/lead-detail-client.tsx`
- Test: `tests/unit/lead-detail-client.test.tsx`

**Interfaces:**
- Consumes: `<Timeline>` (Task 22), `<CustomFieldsPanel>` (Task 23), `<TagPicker>` (Task 19),
  RPC `convert_lead_to_contact` (Task 9), `updateLead` (Task 10), `createNote`/`deleteNote`/
  `togglePinNote` (Task 13), `upsertCustomFieldValue` (Task 12), `attachTag`/`detachTag`/
  `createTag` (Task 11).
- Produces: rota `/leads/[id]` funcional, action `convertLeadToContact`.

- [ ] **Step 1: Adicionar `convertLeadToContact` em `src/server/leads.actions.ts`**

```ts
// Adicionar ao final de src/server/leads.actions.ts (mantendo os imports e exports já existentes)
import type { Database as Db } from '@/types/database.types'

type Contact = Db['public']['Tables']['contacts']['Row']

export async function convertLeadToContact(leadId: string): Promise<ActionResult<Contact>> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('convert_lead_to_contact', { p_lead_id: leadId })
    if (error) throw new Error(error.message)
    return { ok: true, data: data as Contact }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 2: Escrever o teste do client component (falha primeiro)**

```tsx
// tests/unit/lead-detail-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LeadDetailClient } from '@/app/(app)/leads/[id]/lead-detail-client'

const convertLeadToContact = vi.fn()
const updateLead = vi.fn()
vi.mock('@/server/leads.actions', () => ({
  convertLeadToContact: (...args: unknown[]) => convertLeadToContact(...args),
  updateLead: (...args: unknown[]) => updateLead(...args),
}))
vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({ upsertCustomFieldValue: vi.fn() }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  lead: {
    id: 'lead-1', name: 'Pedro Alves', email: 'pedro@acme.com', phone: '11999990000',
    company: null, status: 'novo', temperature: 'morno', converted_contact_id: null, tags: [],
  },
  availableTags: [],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
}

describe('LeadDetailClient', () => {
  it('mostra o nome e os dados do lead', () => {
    render(<LeadDetailClient {...baseProps} />)
    expect(screen.getByText('Pedro Alves')).toBeInTheDocument()
  })

  it('converter em contato chama convertLeadToContact e redireciona', async () => {
    convertLeadToContact.mockResolvedValue({ ok: true, data: { id: 'contact-1' } })
    render(<LeadDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /converter em contato/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirmar conversão/i }))

    await waitFor(() => expect(convertLeadToContact).toHaveBeenCalledWith('lead-1'))
  })

  it('lead já convertido não mostra o botão de converter', () => {
    render(<LeadDetailClient {...baseProps} lead={{ ...baseProps.lead, converted_contact_id: 'contact-1' }} />)
    expect(screen.queryByRole('button', { name: /converter em contato/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /ver contato convertido/i })).toBeInTheDocument()
  })

  it('editar o nome chama updateLead', async () => {
    updateLead.mockResolvedValue({ ok: true, data: {} })
    render(<LeadDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    const nameInput = screen.getByLabelText('Nome')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'Pedro Alves Jr.')
    await userEvent.click(screen.getByRole('button', { name: /salvar/i }))

    await waitFor(() => expect(updateLead).toHaveBeenCalledWith('lead-1', expect.objectContaining({ name: 'Pedro Alves Jr.' })))
  })
})
```

- [ ] **Step 3: Confirmar que falha**

Run: `npm run test -- tests/unit/lead-detail-client.test.tsx`
Expected: FAIL

- [ ] **Step 4: Criar `src/app/(app)/leads/[id]/lead-detail-client.tsx`**

```tsx
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { Timeline } from '@/components/timeline/timeline'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'
import { TagPicker } from '@/components/tags/tag-picker'
import { convertLeadToContact, updateLead } from '@/server/leads.actions'
import { createNote, deleteNote, togglePinNote } from '@/server/notes.actions'
import { upsertCustomFieldValue } from '@/server/custom-fields.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import type { CustomFieldDefinitionLike } from '@/components/custom-fields/custom-field-input'

type Tag = { id: string; name: string; color: string }
type Lead = {
  id: string; name: string; email: string | null; phone: string | null
  company: { id: string; name: string } | null
  status: string; temperature: string; converted_contact_id: string | null; tags: Tag[]
}

export function LeadDetailClient({
  organizationId, currentUserId, lead, availableTags, activityLog, notes, customFieldDefinitions, customFieldValues,
}: {
  organizationId: string
  currentUserId: string
  lead: Lead
  availableTags: Tag[]
  activityLog: { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: (CustomFieldDefinitionLike & { id: string })[]
  customFieldValues: { definition_id: string; value: unknown }[]
}) {
  const router = useRouter()
  const [convertOpen, setConvertOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(lead.name)
  const [email, setEmail] = useState(lead.email ?? '')
  const [phone, setPhone] = useState(lead.phone ?? '')
  const [actionError, setActionError] = useState('')

  async function handleConvert() {
    const result = await convertLeadToContact(lead.id)
    setConvertOpen(false)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.push(`/contacts/${result.data.id}`)
  }

  async function handleSaveEdit() {
    const result = await updateLead(lead.id, { name, email: email || undefined, phone: phone || undefined })
    if (!result.ok) { setActionError(result.message); return }
    setIsEditing(false)
    setActionError('')
    router.refresh()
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
                <label htmlFor="edit-name" className="block text-xs text-gray-500">Nome</label>
                <input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-lg font-semibold" />
                <label htmlFor="edit-email" className="block text-xs text-gray-500">E-mail</label>
                <input id="edit-email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <label htmlFor="edit-phone" className="block text-xs text-gray-500">Telefone</label>
                <input id="edit-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <button type="button" onClick={handleSaveEdit} className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-white">Salvar</button>
              </div>
            ) : (
              <>
                <h1 className="text-lg font-semibold text-gray-900">{lead.name}</h1>
                {lead.company && (
                  <Link href={`/companies/${lead.company.id}`} className="text-sm text-gray-500 hover:underline">{lead.company.name}</Link>
                )}
                <p className="text-sm text-gray-500">{lead.email} · {lead.phone}</p>
              </>
            )}
            <div className="mt-2">
              <TagPicker
                availableTags={availableTags}
                attachedTagIds={lead.tags.map((t) => t.id)}
                onAttach={async (tagId) => {
                  const result = await attachTag('lead', lead.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onDetach={async (tagId) => {
                  const result = await detachTag('lead', lead.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onCreateTag={handleCreateTagAndAttach}
              />
            </div>
            {actionError && <p className="mt-1 text-xs text-danger-600">{actionError}</p>}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" disabled title="Em breve" className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-400">Ligar</button>
            <button type="button" disabled title="Em breve" className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-400">Agendar</button>
            <button type="button" onClick={() => setIsEditing((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
              {isEditing ? 'Cancelar' : 'Editar'}
            </button>
            {lead.converted_contact_id ? (
              <Link href={`/contacts/${lead.converted_contact_id}`} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
                Ver contato convertido
              </Link>
            ) : (
              <button type="button" onClick={() => setConvertOpen(true)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
                Converter em contato
              </button>
            )}
          </div>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Negócios</h2>
          <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhum negócio ainda.</p>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Histórico</h2>
          <Timeline
            activityLog={activityLog}
            notes={notes}
            onAddNote={async (content) => {
              const result = await createNote(organizationId, 'lead', lead.id, currentUserId, content)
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
              const result = await upsertCustomFieldValue(organizationId, definitionId, lead.id, value)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
          />
        </section>
      </div>

      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Converter {lead.name} em contato?</DialogTitle>
            <DialogDescription>O lead fica marcado como convertido e um novo contato é criado com os mesmos dados.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" onClick={handleConvert} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
              Confirmar conversão
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/unit/lead-detail-client.test.tsx`
Expected: PASS

- [ ] **Step 6: Criar `src/app/(app)/leads/[id]/page.tsx`**

```tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LeadDetailClient } from './lead-detail-client'

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: lead } = await supabase
    .from('leads')
    .select('*, companies(id, name), lead_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  if (!lead) notFound()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'lead').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)

  const notes = (notesRaw ?? []).map((note) => {
    const profile = note.profiles as unknown as { full_name: string | null; email: string }
    return { id: note.id, content: note.content, author_name: profile.full_name ?? profile.email, pinned: note.pinned, created_at: note.created_at }
  })

  return (
    <LeadDetailClient
      organizationId={organizationId}
      currentUserId={user!.id}
      lead={{
        id: lead.id, name: lead.name, email: lead.email, phone: lead.phone,
        company: lead.companies as unknown as { id: string; name: string } | null,
        status: lead.status, temperature: lead.temperature, converted_contact_id: lead.converted_contact_id,
        tags: (lead.lead_tags ?? []).map((lt: { tags: unknown }) => lt.tags) as never,
      }}
      availableTags={tags ?? []}
      activityLog={activityLog ?? []}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
    />
  )
}
```

- [ ] **Step 7: Commit**

```bash
git add src/server/leads.actions.ts "src/app/(app)/leads/[id]" tests/unit/lead-detail-client.test.tsx
git commit -m "feat: pagina 360 do lead e conversao em contato"
```

---

## Task 25: Página de Lista de Contatos (`/contacts`) + drawer de criação + duplicidade

**Files:**
- Create: `src/app/(app)/contacts/contacts-list-client.tsx`
- Modify: `src/app/(app)/contacts/page.tsx`
- Test: `tests/unit/contacts-list-client.test.tsx`

**Interfaces:**
- Consumes: mesmos componentes compartilhados da Task 21, mas com `createContact`/`checkDuplicates`
  (Task 10 — `checkDuplicates` já existe em `leads.actions.ts`; reutilizar de lá, é a mesma função
  de busca cross-entidade).
- Produces: rota `/contacts` funcional.

- [ ] **Step 1: Escrever o teste do client component (falha primeiro)**

```tsx
// tests/unit/contacts-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContactsListClient } from '@/app/(app)/contacts/contacts-list-client'

const createContact = vi.fn()
vi.mock('@/server/contacts.actions', () => ({
  createContact: (...args: unknown[]) => createContact(...args),
}))
const checkDuplicates = vi.fn()
vi.mock('@/server/leads.actions', () => ({
  checkDuplicates: (...args: unknown[]) => checkDuplicates(...args),
}))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
vi.mock('@/server/saved-views.actions', () => ({ createSavedView: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  contacts: [{ id: 'c1', name: 'João Lima', email: 'joao@teste.local', phone: '11999990000', whatsapp: null, position: 'Gerente', owner_id: null, tags: [] }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('ContactsListClient', () => {
  it('renderiza os contatos recebidos', () => {
    render(<ContactsListClient {...baseProps} />)
    expect(screen.getByText('João Lima')).toBeInTheDocument()
  })

  it('criar um contato sem duplicidade chama createContact', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createContact.mockResolvedValue({ ok: true, data: { id: 'c2', name: 'Novo Contato' } })

    render(<ContactsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo contato/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Novo Contato')
    await userEvent.click(screen.getByRole('button', { name: /^criar contato$/i }))

    await waitFor(() => expect(createContact).toHaveBeenCalledWith('org-1', expect.objectContaining({ name: 'Novo Contato' })))
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/contacts-list-client.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/app/(app)/contacts/contacts-list-client.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { FilterBuilder, type FilterableField } from '@/components/entity-table/filter-builder'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { createContact } from '@/server/contacts.actions'
import { checkDuplicates } from '@/server/leads.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'
import { createSavedView } from '@/server/saved-views.actions'
import { encodeFilterState, type FilterState } from '@/lib/filter-state'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Contact = {
  id: string; name: string; email: string | null; phone: string | null; whatsapp: string | null
  position: string | null; owner_id: string | null; tags: Tag[]
}
type SavedView = { id: string; name: string; filters: FilterState; columns: ColumnState; sort: { field: string; direction: 'asc' | 'desc' } }

const BASE_COLUMNS: Omit<ColumnConfig, 'render'>[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'phone', label: 'Telefone' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'position', label: 'Cargo' },
  { key: 'tags', label: 'Tags' },
]

const FILTERABLE_FIELDS: FilterableField[] = [
  { key: 'name', label: 'Nome', type: 'text' },
  { key: 'email', label: 'E-mail', type: 'text' },
  { key: 'position', label: 'Cargo', type: 'text' },
]

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['name', 'email', 'phone', 'whatsapp', 'position', 'tags'],
  order: ['name', 'email', 'phone', 'whatsapp', 'position', 'tags'],
  widths: {},
}

export function ContactsListClient({
  organizationId, currentUserId, contacts, tags, owners, savedViews, initialFilter, initialSort,
}: {
  organizationId: string
  currentUserId: string
  contacts: Contact[]
  tags: Tag[]
  owners: Owner[]
  savedViews: SavedView[]
  initialFilter: FilterState | null
  initialSort: { field: string; direction: 'asc' | 'desc' }
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  const [columnState, setColumnState] = useState<ColumnState>(DEFAULT_COLUMN_STATE)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [filter, setFilter] = useState<FilterState>(initialFilter ?? { combinator: 'and', conditions: [] })
  const [showFilters, setShowFilters] = useState(false)

  const [drawerOpen, setDrawerOpen] = useState(searchParams.get('new') === '1')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [duplicates, setDuplicates] = useState<{ type: string; id: string; name: string }[]>([])
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')

  function applyFilter(nextFilter: FilterState) {
    setFilter(nextFilter)
    const params = new URLSearchParams(searchParams.toString())
    params.set('filter', encodeFilterState(nextFilter))
    router.push(`/contacts?${params.toString()}`)
  }

  function handleSortChange(sort: { field: string; direction: 'asc' | 'desc' }) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('sort', `${sort.field}:${sort.direction}`)
    router.push(`/contacts?${params.toString()}`)
  }

  async function handleCheckDuplicates(nextEmail: string, nextPhone: string) {
    if (!nextEmail && !nextPhone) { setDuplicates([]); return }
    const result = await checkDuplicates(organizationId, { email: nextEmail || undefined, phone: nextPhone || undefined })
    if (result.ok) setDuplicates(result.data)
  }

  function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    startTransition(async () => {
      const result = await createContact(organizationId, { name, email: email || undefined, phone: phone || undefined })
      if (!result.ok) { setFormError(result.message); return }
      setDrawerOpen(false)
      setName(''); setEmail(''); setPhone(''); setDuplicates([])
      router.refresh()
    })
  }

  async function handleCreateTag(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return result.data
  }

  async function handleSaveView() {
    const viewName = window.prompt('Nome da view')
    if (!viewName) return
    const result = await createSavedView(organizationId, currentUserId, 'contact', viewName, { filters: filter, columns: columnState, sort: initialSort })
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  const columns: ColumnConfig[] = BASE_COLUMNS.map((column) => {
    if (column.key === 'name') {
      return {
        ...column,
        render: (row) => (
          <Link href={`/contacts/${row.id}`} className="font-medium text-gray-900 hover:underline">
            {row.name as string}
          </Link>
        ),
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
              const result = await attachTag('contact', row.id as string, tagId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDetach={async (tagId) => {
              const result = await detachTag('contact', row.id as string, tagId)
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

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Contatos</h1>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setShowFilters((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Filtros
          </button>
          <button type="button" onClick={handleSaveView} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
            Salvar view
          </button>
          <button type="button" onClick={() => setDrawerOpen(true)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
            Novo contato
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
            const result = await bulkUpdateOwner('contact', selectedIds, ownerId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onAddTag={(tagId) => startTransition(async () => {
            const result = await bulkAddTag('contact', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onRemoveTag={(tagId) => startTransition(async () => {
            const result = await bulkRemoveTag('contact', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onDelete={() => startTransition(async () => {
            const result = await bulkDelete('contact', selectedIds)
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
        rows={contacts}
        getRowId={(row) => row.id as string}
        sort={initialSort}
        onSortChange={handleSortChange}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyState={<p className="text-sm text-gray-500">Você ainda não tem contatos. Crie o primeiro ou converta um lead.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo contato</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="contact-name" className="mb-1 block text-xs text-gray-500">Nome</label>
              <input id="contact-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="contact-email" className="mb-1 block text-xs text-gray-500">E-mail</label>
              <input
                id="contact-email" type="email" value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => handleCheckDuplicates(email, phone)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="contact-phone" className="mb-1 block text-xs text-gray-500">Telefone</label>
              <input
                id="contact-phone" value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => handleCheckDuplicates(email, phone)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>

            {duplicates.length > 0 && (
              <p className="text-xs text-amber-700">
                Já existe um registro com este e-mail ou telefone: {duplicates.map((d) => d.name).join(', ')}
              </p>
            )}
            {formError && <p className="text-xs text-danger-600">{formError}</p>}

            <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar contato'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/contacts-list-client.test.tsx`
Expected: PASS

- [ ] **Step 5: Substituir `src/app/(app)/contacts/page.tsx`**

```tsx
import { createClient } from '@/lib/supabase/server'
import { decodeFilterState, applyFilterToQuery } from '@/lib/filter-state'
import { ContactsListClient } from './contacts-list-client'

export default async function ContactsPage({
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
  const [sortField, sortDir] = (params.sort ?? 'created_at:desc').split(':') as [string, 'asc' | 'desc']

  let query = supabase
    .from('contacts')
    .select('*, contact_tags(tag_id, tags(id, name, color))')
    .eq('organization_id', organizationId)
  query = applyFilterToQuery(query as never, filterState) as typeof query
  const { data: contactsRaw } = await query.order(sortField, { ascending: sortDir === 'asc' })

  const contacts = (contactsRaw ?? []).map((contact) => ({
    ...contact,
    tags: (contact.contact_tags ?? []).map((ct: { tags: { id: string; name: string; color: string } }) => ct.tags),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })
  const { data: savedViews } = await supabase
    .from('saved_views').select('*').eq('owner_id', user!.id).eq('entity_type', 'contact').order('created_at')

  return (
    <ContactsListClient
      organizationId={organizationId}
      currentUserId={user!.id}
      contacts={contacts as never}
      tags={tags ?? []}
      owners={owners}
      savedViews={(savedViews ?? []) as never}
      initialFilter={filterState}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add src/app/\(app\)/contacts/contacts-list-client.tsx "src/app/(app)/contacts/page.tsx" tests/unit/contacts-list-client.test.tsx
git commit -m "feat: pagina de lista de contatos funcional"
```

---

## Task 26: Página 360º do Contato (`/contacts/[id]`)

**Files:**
- Create: `src/app/(app)/contacts/[id]/page.tsx`
- Create: `src/app/(app)/contacts/[id]/contact-detail-client.tsx`
- Test: `tests/unit/contact-detail-client.test.tsx`

**Interfaces:**
- Consumes: `<Timeline>` (Task 22), `<CustomFieldsPanel>` (Task 23), `<TagPicker>` (Task 19),
  `updateContact` (Task 10), `createNote`/`deleteNote`/`togglePinNote` (Task 13),
  `upsertCustomFieldValue` (Task 12), `attachTag`/`detachTag`/`createTag` (Task 11).
- Produces: rota `/contacts/[id]` funcional.

- [ ] **Step 1: Escrever o teste do client component (falha primeiro)**

```tsx
// tests/unit/contact-detail-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContactDetailClient } from '@/app/(app)/contacts/[id]/contact-detail-client'

const updateContact = vi.fn()
vi.mock('@/server/contacts.actions', () => ({
  updateContact: (...args: unknown[]) => updateContact(...args),
}))
vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }), deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({ upsertCustomFieldValue: vi.fn() }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  contact: {
    id: 'contact-1', name: 'João Lima', email: 'joao@teste.local', phone: '11999990000',
    company: null, converted_from_lead_id: null, tags: [],
  },
  availableTags: [],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
}

describe('ContactDetailClient', () => {
  it('mostra o nome do contato', () => {
    render(<ContactDetailClient {...baseProps} />)
    expect(screen.getByText('João Lima')).toBeInTheDocument()
  })

  it('mostra link para o lead de origem quando o contato veio de uma conversão', () => {
    render(<ContactDetailClient {...baseProps} contact={{ ...baseProps.contact, converted_from_lead_id: 'lead-1' }} />)
    expect(screen.getByRole('link', { name: /ver lead de origem/i })).toHaveAttribute('href', '/leads/lead-1')
  })

  it('editar o nome chama updateContact', async () => {
    updateContact.mockResolvedValue({ ok: true, data: {} })
    render(<ContactDetailClient {...baseProps} />)

    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    const nameInput = screen.getByLabelText('Nome')
    await userEvent.clear(nameInput)
    await userEvent.type(nameInput, 'João Lima Jr.')
    await userEvent.click(screen.getByRole('button', { name: /salvar/i }))

    await waitFor(() => expect(updateContact).toHaveBeenCalledWith('contact-1', expect.objectContaining({ name: 'João Lima Jr.' })))
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/contact-detail-client.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/app/(app)/contacts/[id]/contact-detail-client.tsx`**

```tsx
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Timeline } from '@/components/timeline/timeline'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'
import { TagPicker } from '@/components/tags/tag-picker'
import { updateContact } from '@/server/contacts.actions'
import { createNote, deleteNote, togglePinNote } from '@/server/notes.actions'
import { upsertCustomFieldValue } from '@/server/custom-fields.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import type { CustomFieldDefinitionLike } from '@/components/custom-fields/custom-field-input'

type Tag = { id: string; name: string; color: string }
type Contact = {
  id: string; name: string; email: string | null; phone: string | null
  company: { id: string; name: string } | null
  converted_from_lead_id: string | null
  tags: Tag[]
}

export function ContactDetailClient({
  organizationId, currentUserId, contact, availableTags, activityLog, notes, customFieldDefinitions, customFieldValues,
}: {
  organizationId: string
  currentUserId: string
  contact: Contact
  availableTags: Tag[]
  activityLog: { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: (CustomFieldDefinitionLike & { id: string })[]
  customFieldValues: { definition_id: string; value: unknown }[]
}) {
  const router = useRouter()
  const [isEditing, setIsEditing] = useState(false)
  const [name, setName] = useState(contact.name)
  const [email, setEmail] = useState(contact.email ?? '')
  const [phone, setPhone] = useState(contact.phone ?? '')
  const [actionError, setActionError] = useState('')

  async function handleSaveEdit() {
    const result = await updateContact(contact.id, { name, email: email || undefined, phone: phone || undefined })
    if (!result.ok) { setActionError(result.message); return }
    setIsEditing(false)
    setActionError('')
    router.refresh()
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
                <label htmlFor="edit-name" className="block text-xs text-gray-500">Nome</label>
                <input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-lg font-semibold" />
                <label htmlFor="edit-email" className="block text-xs text-gray-500">E-mail</label>
                <input id="edit-email" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <label htmlFor="edit-phone" className="block text-xs text-gray-500">Telefone</label>
                <input id="edit-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-md border border-gray-200 px-2 py-1 text-sm" />
                <button type="button" onClick={handleSaveEdit} className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-white">Salvar</button>
              </div>
            ) : (
              <>
                <h1 className="text-lg font-semibold text-gray-900">{contact.name}</h1>
                {contact.company && (
                  <Link href={`/companies/${contact.company.id}`} className="text-sm text-gray-500 hover:underline">{contact.company.name}</Link>
                )}
                <p className="text-sm text-gray-500">{contact.email} · {contact.phone}</p>
                {contact.converted_from_lead_id && (
                  <Link href={`/leads/${contact.converted_from_lead_id}`} className="text-xs text-accent hover:underline">
                    Ver lead de origem
                  </Link>
                )}
              </>
            )}
            <div className="mt-2">
              <TagPicker
                availableTags={availableTags}
                attachedTagIds={contact.tags.map((t) => t.id)}
                onAttach={async (tagId) => {
                  const result = await attachTag('contact', contact.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onDetach={async (tagId) => {
                  const result = await detachTag('contact', contact.id, tagId)
                  if (!result.ok) { setActionError(result.message); return }
                  setActionError('')
                  router.refresh()
                }}
                onCreateTag={handleCreateTagAndAttach}
              />
            </div>
            {actionError && <p className="mt-1 text-xs text-danger-600">{actionError}</p>}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" disabled title="Em breve" className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-400">Ligar</button>
            <button type="button" disabled title="Em breve" className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-400">Agendar</button>
            <button type="button" onClick={() => setIsEditing((v) => !v)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
              {isEditing ? 'Cancelar' : 'Editar'}
            </button>
          </div>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Negócios</h2>
          <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhum negócio ainda.</p>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Histórico</h2>
          <Timeline
            activityLog={activityLog}
            notes={notes}
            onAddNote={async (content) => {
              const result = await createNote(organizationId, 'contact', contact.id, currentUserId, content)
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
              const result = await upsertCustomFieldValue(organizationId, definitionId, contact.id, value)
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

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/contact-detail-client.test.tsx`
Expected: PASS

- [ ] **Step 5: Criar `src/app/(app)/contacts/[id]/page.tsx`**

```tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ContactDetailClient } from './contact-detail-client'

export default async function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: contact } = await supabase
    .from('contacts')
    .select('*, companies(id, name), contact_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  if (!contact) notFound()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'contact').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)

  const notes = (notesRaw ?? []).map((note) => {
    const profile = note.profiles as unknown as { full_name: string | null; email: string }
    return { id: note.id, content: note.content, author_name: profile.full_name ?? profile.email, pinned: note.pinned, created_at: note.created_at }
  })

  return (
    <ContactDetailClient
      organizationId={organizationId}
      currentUserId={user!.id}
      contact={{
        id: contact.id, name: contact.name, email: contact.email, phone: contact.phone,
        company: contact.companies as unknown as { id: string; name: string } | null,
        converted_from_lead_id: contact.converted_from_lead_id,
        tags: (contact.contact_tags ?? []).map((ct: { tags: unknown }) => ct.tags) as never,
      }}
      availableTags={tags ?? []}
      activityLog={activityLog ?? []}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
    />
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add "src/app/(app)/contacts/[id]" tests/unit/contact-detail-client.test.tsx
git commit -m "feat: pagina 360 do contato"
```

---

## Task 27: Empresas — lista (`/companies`), criação e página de detalhe (`/companies/[id]`)

**Files:**
- Create: `src/app/(app)/companies/companies-list-client.tsx`
- Modify: `src/app/(app)/companies/page.tsx`
- Create: `src/app/(app)/companies/[id]/page.tsx`
- Create: `src/app/(app)/companies/[id]/company-detail-client.tsx`
- Test: `tests/unit/companies-list-client.test.tsx`, `tests/unit/company-detail-client.test.tsx`

**Interfaces:**
- Consumes: `createCompany` (Task 10), `<EntityTable>`/`<FilterBuilder>`/`<BulkActionBar>`
  (Tasks 16/17/20), `<TagPicker>` (Task 19), `<Timeline>` (Task 22), `<CustomFieldsPanel>`
  (Task 23). Sem checagem de duplicidade (seção 30 do PROMPT MESTRE não pede isso para empresas).
- Produces: rotas `/companies` e `/companies/[id]` funcionais.

- [ ] **Step 1: Escrever os testes (falha primeiro)**

```tsx
// tests/unit/companies-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CompaniesListClient } from '@/app/(app)/companies/companies-list-client'

const createCompany = vi.fn()
vi.mock('@/server/companies.actions', () => ({ createCompany: (...args: unknown[]) => createCompany(...args) }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const baseProps = {
  organizationId: 'org-1',
  companies: [{ id: 'co1', name: 'Acme Ltda', domain: 'acme.com', segment: 'Varejo', owner_id: null, tags: [] }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('CompaniesListClient', () => {
  it('renderiza as empresas recebidas', () => {
    render(<CompaniesListClient {...baseProps} />)
    expect(screen.getByText('Acme Ltda')).toBeInTheDocument()
  })

  it('criar uma empresa chama createCompany', async () => {
    createCompany.mockResolvedValue({ ok: true, data: { id: 'co2', name: 'Nova Empresa' } })
    render(<CompaniesListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /nova empresa/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Nova Empresa')
    await userEvent.click(screen.getByRole('button', { name: /^criar empresa$/i }))
    await waitFor(() => expect(createCompany).toHaveBeenCalledWith('org-1', expect.objectContaining({ name: 'Nova Empresa' })))
  })
})
```

```tsx
// tests/unit/company-detail-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CompanyDetailClient } from '@/app/(app)/companies/[id]/company-detail-client'

vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }), deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({ upsertCustomFieldValue: vi.fn() }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  company: { id: 'co1', name: 'Acme Ltda', domain: 'acme.com', tags: [] },
  contacts: [{ id: 'c1', name: 'João Lima', email: 'joao@teste.local' }],
  availableTags: [],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
}

describe('CompanyDetailClient', () => {
  it('mostra o nome da empresa e os contatos vinculados', () => {
    render(<CompanyDetailClient {...baseProps} />)
    expect(screen.getByText('Acme Ltda')).toBeInTheDocument()
    expect(screen.getByText('João Lima')).toBeInTheDocument()
  })

  it('sem contatos vinculados, mostra empty state', () => {
    render(<CompanyDetailClient {...baseProps} contacts={[]} />)
    expect(screen.getByText(/nenhum contato vinculado ainda/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falham**

Run: `npm run test -- tests/unit/companies-list-client.test.tsx tests/unit/company-detail-client.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/app/(app)/companies/companies-list-client.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'
import { TagPicker } from '@/components/tags/tag-picker'
import { createCompany } from '@/server/companies.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import { bulkUpdateOwner, bulkAddTag, bulkRemoveTag, bulkDelete } from '@/server/bulk-actions.actions'

type Tag = { id: string; name: string; color: string }
type Owner = { id: string; name: string }
type Company = { id: string; name: string; domain: string | null; segment: string | null; owner_id: string | null; tags: Tag[] }

const BASE_COLUMNS: Omit<ColumnConfig, 'render'>[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'domain', label: 'Domínio' },
  { key: 'segment', label: 'Segmento' },
  { key: 'tags', label: 'Tags' },
]

const DEFAULT_COLUMN_STATE: ColumnState = {
  visible: ['name', 'domain', 'segment', 'tags'], order: ['name', 'domain', 'segment', 'tags'], widths: {},
}

export function CompaniesListClient({
  organizationId, companies, tags, owners, initialSort,
}: {
  organizationId: string
  companies: Company[]
  tags: Tag[]
  owners: Owner[]
  initialSort: { field: string; direction: 'asc' | 'desc' }
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()
  const [columnState, setColumnState] = useState<ColumnState>(DEFAULT_COLUMN_STATE)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [drawerOpen, setDrawerOpen] = useState(searchParams.get('new') === '1')
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [formError, setFormError] = useState('')
  const [actionError, setActionError] = useState('')

  function handleSortChange(sort: { field: string; direction: 'asc' | 'desc' }) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('sort', `${sort.field}:${sort.direction}`)
    router.push(`/companies?${params.toString()}`)
  }

  function handleCreateSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    startTransition(async () => {
      const result = await createCompany(organizationId, { name, domain: domain || undefined })
      if (!result.ok) { setFormError(result.message); return }
      setDrawerOpen(false)
      setName(''); setDomain('')
      router.refresh()
    })
  }

  async function handleCreateTag(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    router.refresh()
    return result.data
  }

  const columns: ColumnConfig[] = BASE_COLUMNS.map((column) => {
    if (column.key === 'name') {
      return {
        ...column,
        render: (row) => (
          <Link href={`/companies/${row.id}`} className="font-medium text-gray-900 hover:underline">
            {row.name as string}
          </Link>
        ),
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
              const result = await attachTag('company', row.id as string, tagId)
              if (!result.ok) { setActionError(result.message); return }
              setActionError('')
              router.refresh()
            }}
            onDetach={async (tagId) => {
              const result = await detachTag('company', row.id as string, tagId)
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

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Empresas</h1>
        <button type="button" onClick={() => setDrawerOpen(true)} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
          Nova empresa
        </button>
      </div>

      {selectedIds.length > 0 && (
        <BulkActionBar
          count={selectedIds.length}
          owners={owners}
          tags={tags}
          onUpdateOwner={(ownerId) => startTransition(async () => {
            const result = await bulkUpdateOwner('company', selectedIds, ownerId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onAddTag={(tagId) => startTransition(async () => {
            const result = await bulkAddTag('company', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onRemoveTag={(tagId) => startTransition(async () => {
            const result = await bulkRemoveTag('company', selectedIds, tagId)
            if (!result.ok) { setActionError(result.message); return }
            setActionError('')
            router.refresh()
          })}
          onDelete={() => startTransition(async () => {
            const result = await bulkDelete('company', selectedIds)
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
        rows={companies}
        getRowId={(row) => row.id as string}
        sort={initialSort}
        onSortChange={handleSortChange}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        emptyState={<p className="text-sm text-gray-500">Você ainda não tem empresas cadastradas.</p>}
      />

      <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova empresa</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-3">
            <div>
              <label htmlFor="company-name" className="mb-1 block text-xs text-gray-500">Nome</label>
              <input id="company-name" required value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            <div>
              <label htmlFor="company-domain" className="mb-1 block text-xs text-gray-500">Domínio</label>
              <input id="company-domain" value={domain} onChange={(e) => setDomain(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
            </div>
            {formError && <p className="text-xs text-danger-600">{formError}</p>}
            <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {isPending ? 'Criando...' : 'Criar empresa'}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
```

- [ ] **Step 4: Substituir `src/app/(app)/companies/page.tsx`**

```tsx
import { createClient } from '@/lib/supabase/server'

import { CompaniesListClient } from './companies-list-client'

export default async function CompaniesPage({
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

  const [sortField, sortDir] = (params.sort ?? 'created_at:desc').split(':') as [string, 'asc' | 'desc']

  const { data: companiesRaw } = await supabase
    .from('companies')
    .select('*, company_tags(tag_id, tags(id, name, color))')
    .eq('organization_id', organizationId)
    .order(sortField, { ascending: sortDir === 'asc' })

  const companies = (companiesRaw ?? []).map((company) => ({
    ...company,
    tags: (company.company_tags ?? []).map((ct: { tags: { id: string; name: string; color: string } }) => ct.tags),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

  return (
    <CompaniesListClient
      organizationId={organizationId}
      companies={companies as never}
      tags={tags ?? []}
      owners={owners}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
```

- [ ] **Step 5: Rodar o teste da lista**

Run: `npm run test -- tests/unit/companies-list-client.test.tsx`
Expected: PASS

- [ ] **Step 6: Criar `src/app/(app)/companies/[id]/company-detail-client.tsx`**

```tsx
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Timeline } from '@/components/timeline/timeline'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'
import { TagPicker } from '@/components/tags/tag-picker'
import { createNote, deleteNote, togglePinNote } from '@/server/notes.actions'
import { upsertCustomFieldValue } from '@/server/custom-fields.actions'
import { createTag, attachTag, detachTag } from '@/server/tags.actions'
import type { CustomFieldDefinitionLike } from '@/components/custom-fields/custom-field-input'

type Tag = { id: string; name: string; color: string }
type Company = { id: string; name: string; domain: string | null; tags: Tag[] }
type ContactSummary = { id: string; name: string; email: string | null }

export function CompanyDetailClient({
  organizationId, currentUserId, company, contacts, availableTags, activityLog, notes, customFieldDefinitions, customFieldValues,
}: {
  organizationId: string
  currentUserId: string
  company: Company
  contacts: ContactSummary[]
  availableTags: Tag[]
  activityLog: { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: (CustomFieldDefinitionLike & { id: string })[]
  customFieldValues: { definition_id: string; value: unknown }[]
}) {
  const router = useRouter()
  const [actionError, setActionError] = useState('')

  async function handleCreateTagAndAttach(tagName: string) {
    const result = await createTag(organizationId, tagName)
    if (!result.ok) throw new Error(result.message)
    return result.data
  }

  return (
    <div className="grid grid-cols-3 gap-6">
      <div className="col-span-2 space-y-4">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">{company.name}</h1>
          {company.domain && <p className="text-sm text-gray-500">{company.domain}</p>}
          {actionError && <p className="mt-1 text-xs text-danger-600">{actionError}</p>}
          <div className="mt-2">
            <TagPicker
              availableTags={availableTags}
              attachedTagIds={company.tags.map((t) => t.id)}
              onAttach={async (tagId) => {
                const result = await attachTag('company', company.id, tagId)
                if (!result.ok) { setActionError(result.message); return }
                setActionError('')
                router.refresh()
              }}
              onDetach={async (tagId) => {
                const result = await detachTag('company', company.id, tagId)
                if (!result.ok) { setActionError(result.message); return }
                setActionError('')
                router.refresh()
              }}
              onCreateTag={handleCreateTagAndAttach}
            />
          </div>
        </div>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Contatos</h2>
          {contacts.length === 0 ? (
            <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhum contato vinculado ainda.</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {contacts.map((contact) => (
                <li key={contact.id} className="p-3 text-sm">
                  <Link href={`/contacts/${contact.id}`} className="font-medium text-gray-900 hover:underline">{contact.name}</Link>
                  <span className="ml-2 text-gray-500">{contact.email}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Negócios</h2>
          <p className="rounded-lg border border-dashed border-gray-200 p-6 text-center text-sm text-gray-400">Nenhum negócio ainda.</p>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">Histórico</h2>
          <Timeline
            activityLog={activityLog}
            notes={notes}
            onAddNote={async (content) => {
              const result = await createNote(organizationId, 'company', company.id, currentUserId, content)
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
              const result = await upsertCustomFieldValue(organizationId, definitionId, company.id, value)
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

- [ ] **Step 7: Rodar o teste do detalhe**

Run: `npm run test -- tests/unit/company-detail-client.test.tsx`
Expected: PASS

- [ ] **Step 8: Criar `src/app/(app)/companies/[id]/page.tsx`**

```tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CompanyDetailClient } from './company-detail-client'

export default async function CompanyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: company } = await supabase
    .from('companies')
    .select('*, company_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  if (!company) notFound()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: contacts } = await supabase.from('contacts').select('id, name, email').eq('company_id', id)
  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'company').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)

  const notes = (notesRaw ?? []).map((note) => {
    const profile = note.profiles as unknown as { full_name: string | null; email: string }
    return { id: note.id, content: note.content, author_name: profile.full_name ?? profile.email, pinned: note.pinned, created_at: note.created_at }
  })

  return (
    <CompanyDetailClient
      organizationId={organizationId}
      currentUserId={user!.id}
      company={{
        id: company.id, name: company.name, domain: company.domain,
        tags: (company.company_tags ?? []).map((ct: { tags: unknown }) => ct.tags) as never,
      }}
      contacts={contacts ?? []}
      availableTags={tags ?? []}
      activityLog={activityLog ?? []}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
    />
  )
}
```

- [ ] **Step 9: Commit**

```bash
git add "src/app/(app)/companies" tests/unit/companies-list-client.test.tsx tests/unit/company-detail-client.test.tsx
git commit -m "feat: paginas de lista e detalhe de empresas"
```

---

## Task 28: Busca Global funcional (header) — seção 33

**Files:**
- Create: `src/server/search.ts`, `src/server/search.actions.ts`
- Modify: `src/components/layout/header.tsx` (busca real com dropdown de resultados)
- Modify: `src/app/(app)/layout.tsx` (passa `organizationId` para `<Header>`)
- Modify: `tests/unit/header.test.tsx` (novo prop `organizationId` obrigatório)
- Test: `tests/integration/search.test.ts`

**Interfaces:**
- Produces: `searchEntitiesWithClient`, action `searchEntities` — busca por nome/e-mail/telefone em
  leads, contatos e empresas, até 5 resultados por tipo.

- [ ] **Step 1: Escrever o teste de integração da busca (falha primeiro)**

```ts
// tests/integration/search.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { searchEntitiesWithClient } from '@/server/search'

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

describe('searchEntitiesWithClient', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`search-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`search-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Search Org', org_slug: `search-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientA.from('leads').insert({ organization_id: orgAId, name: 'Fernanda Busca', email: 'fernanda@teste.local' })
    await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Gabriel Contato' })
    await clientA.from('companies').insert({ organization_id: orgAId, name: 'Busca Ltda' })
  })

  it('encontra resultados dos 3 tipos pelo nome', async () => {
    const results = await searchEntitiesWithClient(clientA as never, orgAId, 'Busca')
    expect(results.some((r) => r.type === 'lead' && r.name === 'Fernanda Busca')).toBe(true)
    expect(results.some((r) => r.type === 'company' && r.name === 'Busca Ltda')).toBe(true)
  })

  it('encontra lead pelo e-mail', async () => {
    const results = await searchEntitiesWithClient(clientA as never, orgAId, 'fernanda@teste.local')
    expect(results).toHaveLength(1)
    expect(results[0].name).toBe('Fernanda Busca')
  })

  it('query vazia retorna lista vazia sem consultar o banco', async () => {
    const results = await searchEntitiesWithClient(clientA as never, orgAId, '   ')
    expect(results).toEqual([])
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/search.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/search.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type SearchResult = { type: 'lead' | 'contact' | 'company'; id: string; name: string; subtitle: string | null }

type PersonRow = { id: string; name: string; email: string | null; phone: string | null }
type CompanyRow = { id: string; name: string; domain: string | null }

/**
 * Busca por padrão ilike em várias colunas via chamadas .ilike() separadas (mescladas com
 * dedupe), em vez de um único .or('col.ilike.valor,...'). Evita interpolar `pattern` bruto numa
 * expressão .or() do PostgREST — vírgulas/parênteses no termo buscado (comuns em telefone
 * brasileiro, ex. "(11) 98888-7777") quebrariam a sintaxe (mesma classe de bug já corrigida nas
 * Tasks 10 e 17).
 */
async function searchPeople(
  supabase: SupabaseClient<Database>,
  table: 'leads' | 'contacts',
  organizationId: string,
  pattern: string
): Promise<PersonRow[]> {
  const seen = new Set<string>()
  const rows: PersonRow[] = []
  for (const column of ['name', 'email', 'phone'] as const) {
    const { data, error } = await supabase
      .from(table).select('id, name, email, phone')
      .eq('organization_id', organizationId).ilike(column, pattern).limit(5)
    if (error) throw new Error(`Não foi possível buscar em ${table}.`)
    for (const row of data ?? []) {
      if (!seen.has(row.id)) { seen.add(row.id); rows.push(row) }
    }
  }
  return rows.slice(0, 5)
}

async function searchCompanies(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  pattern: string
): Promise<CompanyRow[]> {
  const seen = new Set<string>()
  const rows: CompanyRow[] = []
  for (const column of ['name', 'domain'] as const) {
    const { data, error } = await supabase
      .from('companies').select('id, name, domain')
      .eq('organization_id', organizationId).ilike(column, pattern).limit(5)
    if (error) throw new Error('Não foi possível buscar em companies.')
    for (const row of data ?? []) {
      if (!seen.has(row.id)) { seen.add(row.id); rows.push(row) }
    }
  }
  return rows.slice(0, 5)
}

export async function searchEntitiesWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  query: string
): Promise<SearchResult[]> {
  const trimmed = query.trim()
  if (!trimmed) return []
  const pattern = `%${trimmed}%`

  const [leads, contacts, companies] = await Promise.all([
    searchPeople(supabase, 'leads', organizationId, pattern),
    searchPeople(supabase, 'contacts', organizationId, pattern),
    searchCompanies(supabase, organizationId, pattern),
  ])

  return [
    ...leads.map((l) => ({ type: 'lead' as const, id: l.id, name: l.name, subtitle: l.email ?? l.phone })),
    ...contacts.map((c) => ({ type: 'contact' as const, id: c.id, name: c.name, subtitle: c.email ?? c.phone })),
    ...companies.map((co) => ({ type: 'company' as const, id: co.id, name: co.name, subtitle: co.domain })),
  ]
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/search.test.ts`
Expected: PASS

- [ ] **Step 5: Criar `src/server/search.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { searchEntitiesWithClient } from './search'
import type { ActionResult } from './action-result'

export async function searchEntities(
  organizationId: string, query: string
): Promise<ActionResult<Awaited<ReturnType<typeof searchEntitiesWithClient>>>> {
  try {
    const supabase = await createClient()
    const data = await searchEntitiesWithClient(supabase, organizationId, query)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 6: Atualizar `tests/unit/header.test.tsx`**

```tsx
// tests/unit/header.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'

vi.mock('@/server/search.actions', () => ({
  searchEntities: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}))

describe('Header', () => {
  it('mostra o nome da organizacao e a busca global', () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    expect(screen.getByText('Steel Fit Academias')).toBeInTheDocument()
    expect(screen.getByLabelText(/busca global/i)).toBeInTheDocument()
  })

  it('lista as opcoes de entidade no menu Criar', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    await userEvent.click(screen.getByRole('button', { name: /criar/i }))
    expect(screen.getByRole('menuitem', { name: 'Lead' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Negócio' })).toBeInTheDocument()
  })

  it('mostra estado vazio no popover de notificacoes', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText(/nenhuma notificação/i)).toBeInTheDocument()
  })

  it('digitar na busca mostra os resultados retornados', async () => {
    const { searchEntities } = await import('@/server/search.actions')
    vi.mocked(searchEntities).mockResolvedValue({
      ok: true, data: [{ type: 'lead', id: 'lead-1', name: 'Maria Souza', subtitle: 'maria@teste.local' }],
    })
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    await userEvent.type(screen.getByLabelText(/busca global/i), 'Maria')
    expect(await screen.findByText('Maria Souza')).toBeInTheDocument()
  })
})
```

- [ ] **Step 7: Confirmar que falha (o Header ainda não tem busca real)**

Run: `npm run test -- tests/unit/header.test.tsx`
Expected: FAIL (último teste)

- [ ] **Step 8: Atualizar `src/components/layout/header.tsx`**

```tsx
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Bell, Plus, Search } from 'lucide-react'
import { searchEntities, type SearchResult } from '@/server/search.actions'

const CREATE_OPTIONS = [
  { label: 'Lead', href: '/leads?new=1' },
  { label: 'Contato', href: '/contacts?new=1' },
  { label: 'Empresa', href: '/companies?new=1' },
  { label: 'Negócio', href: '/deals?new=1' },
  { label: 'Tarefa', href: '/tasks?new=1' },
]

const ROUTE_BY_TYPE: Record<SearchResult['type'], string> = {
  lead: '/leads', contact: '/contacts', company: '/companies',
}

export function Header({
  userEmail, organizationName, organizationId,
}: {
  userEmail: string
  organizationName: string
  organizationId: string
}) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searchOpen, setSearchOpen] = useState(false)

  async function handleQueryChange(value: string) {
    setQuery(value)
    if (!value.trim()) { setResults([]); setSearchOpen(false); return }
    const result = await searchEntities(organizationId, value)
    if (result.ok) {
      setResults(result.data)
      setSearchOpen(true)
    }
  }

  function goToResult(result: SearchResult) {
    setSearchOpen(false)
    setQuery('')
    router.push(`${ROUTE_BY_TYPE[result.type]}/${result.id}`)
  }

  return (
    <header className="flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4">
      <Popover open={searchOpen} onOpenChange={setSearchOpen}>
        <PopoverTrigger asChild>
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <Search className="h-4 w-4" />
            <input
              value={query}
              onChange={(e) => handleQueryChange(e.target.value)}
              placeholder="Buscar contatos, negócios, empresas..."
              aria-label="Busca global"
              className="w-72 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
            />
          </div>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80">
          {results.length === 0 ? (
            <p className="text-sm text-gray-400">Nenhum resultado encontrado.</p>
          ) : (
            <ul className="space-y-1">
              {results.map((result) => (
                <li key={`${result.type}-${result.id}`}>
                  <button
                    type="button" onClick={() => goToResult(result)}
                    className="flex w-full flex-col items-start rounded px-2 py-1 text-left hover:bg-gray-50"
                  >
                    <span className="text-sm text-gray-900">{result.name}</span>
                    {result.subtitle && <span className="text-xs text-gray-400">{result.subtitle}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </PopoverContent>
      </Popover>

      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-500">{organizationName}</span>

        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-1 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
            <Plus className="h-4 w-4" />
            Criar
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {CREATE_OPTIONS.map((option) => (
              <DropdownMenuItem key={option.href} asChild>
                <Link href={option.href}>{option.label}</Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <Popover>
          <PopoverTrigger aria-label="Notificações" className="rounded-md p-2 hover:bg-gray-50">
            <Bell className="h-4 w-4 text-gray-600" />
          </PopoverTrigger>
          <PopoverContent align="end" className="text-sm text-gray-500">
            Nenhuma notificação por enquanto.
          </PopoverContent>
        </Popover>

        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Menu do perfil" className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-xs font-semibold text-gray-700">
            {userEmail.slice(0, 2).toUpperCase()}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled>{userEmail}</DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/settings">Configurações</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <form action="/api/auth/sign-out" method="post">
                <button type="submit" className="w-full text-left">Sair</button>
              </form>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
```

- [ ] **Step 9: Rodar o teste**

Run: `npm run test -- tests/unit/header.test.tsx`
Expected: PASS

- [ ] **Step 10: Atualizar `src/app/(app)/layout.tsx`**

```tsx
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Sidebar } from '@/components/layout/sidebar'
import { Header } from '@/components/layout/header'
import { CommandPalette } from '@/components/layout/command-palette'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: memberships } = await supabase
    .from('memberships')
    .select('organization_id, role, organizations(name)')
    .eq('user_id', user.id)

  if (!memberships || memberships.length === 0) redirect('/onboarding')

  return (
    <div className="flex h-screen bg-gray-25">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          userEmail={user.email!}
          organizationName={memberships[0].organizations?.name ?? ''}
          organizationId={memberships[0].organization_id}
        />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <CommandPalette />
    </div>
  )
}
```

- [ ] **Step 11: Rodar a suíte completa e o build**

Run: `npm run test && npm run build`
Expected: PASS

- [ ] **Step 12: Commit**

```bash
git add src/server/search.ts src/server/search.actions.ts src/components/layout/header.tsx "src/app/(app)/layout.tsx" tests/unit/header.test.tsx tests/integration/search.test.ts
git commit -m "feat: busca global funcional no header"
```

---

## Task 29: Command Palette com ações "criar lead/contato/empresa" — seção 34

**Files:**
- Modify: `src/components/layout/command-palette.tsx`
- Modify: `tests/unit/command-palette.test.tsx`

**Interfaces:**
- Consumes: `NAV_ITEMS`/`SETTINGS_ITEM` (Fase 0, inalterados).
- Produces: grupo "Criar" no command palette, navegando para as rotas `?new=1` já entendidas pelas
  Tasks 21/25/27.

- [ ] **Step 1: Atualizar o teste (falha primeiro)**

```tsx
// tests/unit/command-palette.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CommandPalette } from '@/components/layout/command-palette'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

describe('CommandPalette', () => {
  it('abre com Ctrl+K e filtra pelo texto digitado', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Tarefas')

    expect(screen.getByText('Tarefas')).toBeInTheDocument()
    expect(screen.queryByText('Conversas')).not.toBeInTheDocument()
  })

  it('navega para o item selecionado e fecha', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Tarefas')
    await userEvent.click(screen.getByText('Tarefas'))

    expect(push).toHaveBeenCalledWith('/tasks')
  })

  it('lista as ações de criar lead/contato/empresa e navega com o parâmetro new=1', async () => {
    render(<CommandPalette />)
    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    const input = await screen.findByPlaceholderText(/para onde você quer ir/i)
    await userEvent.type(input, 'Criar lead')
    await userEvent.click(screen.getByText('Criar lead'))

    expect(push).toHaveBeenCalledWith('/leads?new=1')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/command-palette.test.tsx`
Expected: FAIL

- [ ] **Step 3: Atualizar `src/components/layout/command-palette.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command'
import { NAV_ITEMS, SETTINGS_ITEM } from './nav-items'

const CREATE_ACTIONS = [
  { label: 'Criar lead', href: '/leads?new=1' },
  { label: 'Criar contato', href: '/contacts?new=1' },
  { label: 'Criar empresa', href: '/companies?new=1' },
]

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  function navigateTo(href: string) {
    setOpen(false)
    router.push(href)
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Para onde você quer ir?" />
      <CommandList>
        <CommandEmpty>Nenhum resultado encontrado.</CommandEmpty>
        <CommandGroup heading="Criar">
          {CREATE_ACTIONS.map((action) => (
            <CommandItem key={action.href} onSelect={() => navigateTo(action.href)}>
              <Plus className="mr-2 h-4 w-4" />
              {action.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Navegar">
          {[...NAV_ITEMS, SETTINGS_ITEM].map((item) => (
            <CommandItem key={item.href} onSelect={() => navigateTo(item.href)}>
              <item.icon className="mr-2 h-4 w-4" />
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/command-palette.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/components/layout/command-palette.tsx tests/unit/command-palette.test.tsx
git commit -m "feat: acoes de criar lead/contato/empresa no command palette"
```

---

## Task 30: Smoke Test E2E — criar lead, converter, anotar

**Files:**
- Create: `tests/e2e/leads-to-contact.spec.ts`

**Interfaces:**
- Consumes: o app rodando de ponta a ponta (`npm run dev`, mesmo padrão de
  `tests/e2e/signup-onboarding.spec.ts` da Fase 0).

- [ ] **Step 1: Escrever o teste e2e**

```ts
// tests/e2e/leads-to-contact.spec.ts
import { test, expect } from '@playwright/test'

test('cria um lead, converte em contato e adiciona uma nota', async ({ page }) => {
  const uniqueEmail = `e2e-leads-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E Leads')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByRole('heading', { name: 'Como se chama sua empresa?' })).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E Leads')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()
  await expect(page).toHaveURL('/')

  await page.getByRole('link', { name: 'Leads' }).click()
  await expect(page).toHaveURL('/leads')

  await page.getByRole('button', { name: 'Novo lead' }).click()
  await page.getByLabel('Nome').fill('Cliente E2E')
  await page.getByRole('button', { name: 'Criar lead' }).click()

  const leadLink = page.getByRole('link', { name: 'Cliente E2E' })
  await expect(leadLink).toBeVisible()
  await leadLink.click()

  await expect(page.getByRole('heading', { name: 'Cliente E2E' })).toBeVisible()
  await page.getByRole('button', { name: 'Converter em contato' }).click()
  await page.getByRole('button', { name: 'Confirmar conversão' }).click()

  await expect(page).toHaveURL(/\/contacts\/.+/)
  await expect(page.getByRole('heading', { name: 'Cliente E2E' })).toBeVisible()

  await page.getByLabel('Nova nota').fill('Primeira conversa realizada com sucesso.')
  await page.getByRole('button', { name: 'Adicionar nota' }).click()

  await expect(page.getByText('Primeira conversa realizada com sucesso.')).toBeVisible()
})
```

- [ ] **Step 2: Rodar o teste e2e (requer `npx supabase start` e o app parado — o Playwright sobe o `npm run dev` sozinho)**

Run: `npm run test:e2e -- tests/e2e/leads-to-contact.spec.ts`
Expected: PASS

- [ ] **Step 3: Rodar a suíte completa de testes e o build uma última vez**

Run: `npx supabase db reset && npm run test && npm run build`
Expected: PASS (todos os testes desta fase, mais os da Fase 0, mais build de produção limpo)

- [ ] **Step 4: Commit**

```bash
git add tests/e2e/leads-to-contact.spec.ts
git commit -m "test: smoke e2e de leads, conversao e notas"
```

---

## Critérios de conclusão (recapitulando a spec)

- [x] Usuário cria um Lead manualmente, edita campos, adiciona tags e um custom field, converte o
  Lead em Contato e o Contato aparece na lista com o histórico preservado (Tasks 2-9, 21, 24).
- [x] Usuário cria uma Empresa e vincula Contatos a ela; a página da Empresa lista esses Contatos
  (Tasks 1, 27).
- [x] Listas de Leads/Contatos/Empresas suportam ordenar, filtrar (AND ou OR), esconder/reordenar
  coluna, seleção múltipla com bulk action, e salvar uma view pessoal (Tasks 16, 17, 20, 21, 25, 27).
- [x] Página 360º mostra timeline real (eventos de sistema + notas) e permite editar custom fields
  inline (Tasks 22-24, 26).
- [x] Dois usuários de organizações diferentes nunca veem Leads/Contatos/Empresas um do outro
  (Tasks 1-9, comprovado por teste automatizado em cada uma).
