# Fase 7 (Relatórios) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir o placeholder de `/reports` por 7 relatórios comerciais + um subsistema de metas (`/goals`), com os pré-requisitos de dados: equipes, probabilidade por etapa e histórico de etapas.

**Architecture:** Server Components carregam dados via RLS (nenhuma RPC de leitura nova); cada relatório é uma função pura `getXReportWithClient(supabase, filters)` em `src/server/reports/*.ts` que faz `SELECT` recortado por data e delega a agregação para funções puras em `src/lib/reports/*.ts` (testadas no Vitest). Gráficos são Client Components com o bloco `chart` do shadcn/ui (Recharts). Três migrations de schema (`teams`/`team_members`, `pipeline_stages.probability`, `deal_stage_history` + backfill) e duas de metas (`goal_metric`, `goals`).

**Tech Stack:** Next.js 16.3.3 (App Router) · React 19.2.8 · TypeScript · Tailwind v4 · shadcn/ui (base radix) · Supabase (Postgres na nuvem, RLS) · Vitest 4 · Playwright.

**Spec:** `docs/superpowers/specs/2026-09-02-fase7-relatorios-design.md` — leia antes de começar qualquer task. O plano argumenta a partir da spec; ambos viajam juntos.

## Global Constraints

Copiadas verbatim do CLAUDE.md / AGENTS.md do projeto — todo requisito de toda task inclui implicitamente esta seção.

- **RLS é o único mecanismo de isolamento.** Toda tabela de negócio carrega `organization_id` e só é visível/editável via Row Level Security. Nunca checar tenant em código de aplicação. Critério não-negociável: usuário da org A nunca lê/lista/modifica linha da org B, em nenhuma tabela, mesmo via chamada direta à API do Supabase.
- **Testando isolamento multi-tenant:** sempre com dois usuários reais logados em duas organizações reais (nunca "usuário real vs. usuário sem organização"), sempre contra o Supabase da nuvem de verdade (nunca mockar o cliente Supabase). Cada cliente Supabase real construído com `{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }` (senão dois clientes colidem via `localStorage` no jsdom).
- **Server Actions retornam `ActionResult<T>`** — `{ ok: true, data: T }` ou `{ ok: false, message: string }` — nunca `throw`. O componente que chama verifica `result.ok`, nunca `try/catch` em volta. (Motivo: Next.js redige mensagens de erro de Server Action em produção.) As funções puras `*WithClient` **podem** `throw` — quem converte é o wrapper `*.actions.ts`.
- **`'use server'` não divide arquivo com outras exportações.** Padrão obrigatório: `nome.ts` (funções puras testáveis `algoWithClient(supabase, ...)`, sem `'use server'`) + `nome.actions.ts` (`'use server'` como diretiva de arquivo no topo, exportando **só** Server Actions async).
- **Design system: tokens reais da marca.** Cores/tipografia/raios vêm de `src/app/globals.css` (`@theme inline`). Nenhuma cor ou espaçamento ad-hoc. shadcn/ui usa `--base radix`.
- **`tsc --noEmit` não pega tudo** — rodar `npm run build` antes de considerar qualquer coisa pronta (o erro de `'use server'` em Client Component só aparece no build).
- **Fuso:** `next.config.ts` fixa `TZ=America/Sao_Paulo`. Lógica de "hoje/semana/mês" no servidor usa helpers de `src/lib/dates.ts`.
- **AGENTS.md:** "This is NOT the Next.js you know" — antes de escrever código de rota/página, ler o guia relevante em `node_modules/next/dist/docs/` (resolvido a partir de `AGENTS.md`).
- **Migrations:** fonte da verdade em `supabase/migrations/`. Aplicar ao projeto na nuvem via ferramenta `apply_migration` do MCP do Supabase. Depois de aplicar migrations, **regenerar** `src/types/database.types.ts` com `npx supabase gen types typescript --project-id <ref> > src/types/database.types.ts` (o `<ref>` é o project ref do Supabase configurado em `.env.local`; se não souber, use `mcp__supabase__list_projects`).
- **Não misturar DDL nova com uso do novo objeto na mesma migration** quando envolver `alter type ... add value` (Postgres rejeita "unsafe use of new value of enum type") — enum novo em arquivo próprio, uso em arquivo seguinte.
- **Testes de integração não são idempotentes** (Supabase na nuvem, sem reset) — cada `describe` cria os próprios usuários/orgs com sufixo `Date.now()`. Timeout padrão 5000ms costuma estourar em testes com muitos round-trips: passar `15_000` como 2º arg do `it(...)` quando o teste cria 2 usuários + org + vários inserts.
- **Suíte:** `npm run test` (Vitest, unit + integração), `npm run test:e2e` (Playwright). Subagentes **não** devem rodar `npm run build`/`test` em background (trava a sessão — lição da Fase 5); rodar em foreground.
- **Execução:** commits direto na `master`, sem worktree, sem remoto. Atualizar a memória `project_fase7_relatorios_status` a cada task concluída (preferência registrada do usuário).

---

## File Structure

**Migrations (novas, em `supabase/migrations/`):**
- `<ts>_teams.sql` — `teams` + `team_members` + RLS + trigger de validação de membro
- `<ts>_pipeline_stage_probability.sql` — coluna `pipeline_stages.probability`
- `<ts>_deal_stage_history.sql` — tabela + trigger `manage_deal_stage_history`
- `<ts>_deal_stage_history_backfill.sql` — migration de dados (arquivo separado)
- `<ts>_goal_metric_enum.sql` — `create type goal_metric` (arquivo separado — enum novo)
- `<ts>_goals.sql` — tabela `goals` + triggers `enforce_goal_authorship` / validação de escopo

**Servidor (`src/server/`):**
- `teams.ts` / `teams.actions.ts` — CRUD de equipes e membros
- `goals.ts` / `goals.actions.ts` — listagem visível por papel, cálculo de progresso, CRUD
- `reports/filters.ts` — `resolveReportFilters` (parsing de querystring + trava por papel + presets de período)
- `reports/dashboard.ts`, `reports/funnel.ts`, `reports/pipeline.ts`, `reports/forecast.ts`, `reports/sellers.ts`, `reports/sources.ts`, `reports/losses.ts` — uma função `getXReportWithClient` cada, só SELECT + delega

**Lib pura (`src/lib/reports/`):**
- `shared.ts` — `percentDelta`, `bucketByDay/Week/Month`, `effectiveProbability`, `conversionRate`, `averageCycleDays`, tipos de filtro
- `dashboard.ts`, `funnel.ts`, `pipeline.ts`, `forecast.ts`, `sellers.ts`, `sources.ts`, `losses.ts` — transformações puras, sem `supabase`

**UI (`src/app/(app)/`):**
- `reports/layout.tsx` — barra de filtros + navegação de abas
- `reports/page.tsx` (Dashboard), `reports/funnel/page.tsx`, `reports/pipeline/page.tsx`, `reports/forecast/page.tsx`, `reports/sellers/page.tsx`, `reports/sources/page.tsx`, `reports/losses/page.tsx`
- `reports/loading.tsx` — skeletons
- `goals/page.tsx` — grid de metas
- `settings/teams/page.tsx` — CRUD de equipes

**Componentes (`src/components/`):**
- `reports/report-filters.tsx`, `reports/report-tabs.tsx`, `reports/kpi-card.tsx`, `reports/empty-report.tsx`
- `reports/charts/` — `time-series.tsx`, `funnel-chart.tsx`, `stacked-value-bar.tsx`, `grouped-bar.tsx`
- `reports/dashboard/`, `reports/funnel/`, `reports/pipeline/`, `reports/forecast/`, `reports/sellers/`, `reports/sources/`, `reports/losses/` — um componente de visualização client por aba
- `goals/goal-card.tsx`, `goals/goal-form-dialog.tsx`, `goals/goals-client.tsx`
- `settings/teams/teams-client.tsx`, `settings/teams/team-form-dialog.tsx`, `settings/teams/team-members-panel.tsx`
- `ui/chart.tsx` — instalado pelo shadcn CLI

**Nav / seed:**
- `src/components/layout/nav-items.ts` — adicionar item "Metas"
- `src/components/layout/command-palette.tsx` — comando "Ir para Metas" + "Criar meta"
- `src/server/seed.ts` — equipes, probabilidade nas etapas, negócios históricos, metas

---

## Task 1: Migration `teams` + `team_members`

**Files:**
- Create: `supabase/migrations/<ts>_teams.sql`
- Create: `tests/integration/teams-schema.test.ts`
- Modify: `src/types/database.types.ts` (regenerado)

**Interfaces:**
- Produces: tabelas `teams(id, organization_id, name, created_at)` e `team_members(team_id, user_id, added_at)`; trigger `validate_team_member_org()`.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/<ts>_teams.sql` (use timestamp UTC atual no formato `AAAAMMDDHHMMSS`):

```sql
create table teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);
create index teams_organization_id_idx on teams (organization_id);

create table team_members (
  team_id uuid not null references teams(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user_id_idx on team_members (user_id);

alter table teams enable row level security;
alter table team_members enable row level security;

create policy "teams_select_org" on teams
  for select using (organization_id in (select public.user_organization_ids()));
create policy "teams_insert_org" on teams
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "teams_update_org" on teams
  for update using (organization_id in (select public.user_organization_ids()));
create policy "teams_delete_org" on teams
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "team_members_select_org" on team_members
  for select using (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));
create policy "team_members_insert_org" on team_members
  for insert with check (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));
create policy "team_members_delete_org" on team_members
  for delete using (team_id in (select id from teams where organization_id in (select public.user_organization_ids())));

-- Um team_member só pode apontar para um usuário que já é membro (memberships) da mesma
-- organização do time. Mesmo padrão de validate_activity_ownership (Fase 3).
create function public.validate_team_member_org()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  team_org_id uuid;
begin
  select organization_id into team_org_id from teams where id = new.team_id;
  if not exists (
    select 1 from memberships
    where organization_id = team_org_id and user_id = new.user_id
  ) then
    raise exception 'Usuário não é membro desta organização';
  end if;
  return new;
end;
$$;

create trigger team_members_validate_org
  before insert on team_members
  for each row execute function public.validate_team_member_org();
```

- [ ] **Step 2: Aplicar a migration ao Supabase da nuvem**

Usar `mcp__supabase__apply_migration` com `name: "teams"` e o SQL acima. Confirmar sucesso com `mcp__supabase__list_migrations`.

- [ ] **Step 3: Regenerar os tipos**

Rodar (foreground): `npx supabase gen types typescript --project-id <ref> > src/types/database.types.ts`
Verificar que `Database['public']['Tables']['teams']` e `['team_members']` existem no arquivo gerado.

- [ ] **Step 4: Escrever o teste de integração**

Criar `tests/integration/teams-schema.test.ts`. Reusar o padrão de `tests/integration/home.test.ts` (helpers `createConfirmedUser`, `signIn`, `admin`).

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
  if (error) throw error
  return data.user!
}
function anon() {
  return createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
}
async function signIn(email: string) {
  const c = anon()
  const { error } = await c.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return c
}

describe('teams / team_members — RLS e validação', () => {
  it('org A não enxerga teams nem team_members da org B; trigger recusa membro de fora da org', async () => {
    const s = Date.now()
    await createConfirmedUser(`teams-a-${s}@teste.local`)
    const a = await signIn(`teams-a-${s}@teste.local`)
    const orgA = await createOrganizationWithClient(a, 'Teams Org A')
    const { data: mA } = await a.from('memberships').select('user_id').eq('organization_id', orgA.id).single()

    await createConfirmedUser(`teams-b-${s}@teste.local`)
    const b = await signIn(`teams-b-${s}@teste.local`)
    const orgB = await createOrganizationWithClient(b, 'Teams Org B')

    const { data: teamB } = await b.from('teams').insert({ organization_id: orgB.id, name: 'Closers' }).select().single()
    expect(teamB).toBeTruthy()

    // org A não vê o time da org B
    const { data: visibleToA } = await a.from('teams').select('id').eq('id', teamB!.id)
    expect(visibleToA).toEqual([])

    // org A não consegue inserir team_member no time da org B (RLS)
    const { error: crossInsert } = await a.from('team_members').insert({ team_id: teamB!.id, user_id: mA!.user_id })
    expect(crossInsert).not.toBeNull()

    // trigger: adicionar na org A um usuário que não é membro da org A
    const { data: teamA } = await a.from('teams').insert({ organization_id: orgA.id, name: 'SDR' }).select().single()
    const outsider = await createConfirmedUser(`teams-outsider-${s}@teste.local`)
    const { error: triggerErr } = await a.from('team_members').insert({ team_id: teamA!.id, user_id: outsider.id })
    expect(triggerErr?.message ?? '').toMatch(/membro desta organização/)

    // caminho feliz: membro real da org A entra no time
    const { error: okErr } = await a.from('team_members').insert({ team_id: teamA!.id, user_id: mA!.user_id })
    expect(okErr).toBeNull()
  }, 15_000)
})
```

- [ ] **Step 5: Rodar o teste**

Run (foreground): `npm run test -- tests/integration/teams-schema.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/ src/types/database.types.ts tests/integration/teams-schema.test.ts
git commit -m "feat: migration de teams + team_members (RLS + validação de membro)"
```

- [ ] **Step 7: Atualizar a memória de status** — criar/atualizar `C:\Users\vinic\.claude\projects\c--Projetos-do-Claude-CRM-Comercial-EasyFunnel\memory\project_fase7_relatorios_status.md` (Task 1 concluída) e o ponteiro em `MEMORY.md`.

---

## Task 2: `src/server/teams.ts` + `teams.actions.ts`

**Files:**
- Create: `src/server/teams.ts`
- Create: `src/server/teams.actions.ts`
- Create: `tests/integration/teams-actions.test.ts`

**Interfaces:**
- Consumes: `Database` types de Task 1.
- Produces:
  - `listTeamsWithClient(supabase, organizationId): Promise<TeamWithMembers[]>` onde `TeamWithMembers = { id: string; name: string; members: { userId: string; name: string | null; email: string | null }[] }`
  - `createTeamWithClient(supabase, organizationId, name): Promise<{ id: string; name: string }>`
  - `renameTeamWithClient(supabase, teamId, name): Promise<void>`
  - `deleteTeamWithClient(supabase, teamId): Promise<void>`
  - `addTeamMemberWithClient(supabase, teamId, userId): Promise<void>`
  - `removeTeamMemberWithClient(supabase, teamId, userId): Promise<void>`
  - `resolveTeamMemberIdsWithClient(supabase, teamId): Promise<string[]>` — usada pelos relatórios e pelas metas para expandir um `teamId` na lista de `owner_id`s.
  - Actions em `teams.actions.ts`: `createTeam(organizationId, name)`, `renameTeam(teamId, name)`, `deleteTeam(teamId)`, `addTeamMember(teamId, userId)`, `removeTeamMember(teamId, userId)` — cada uma `Promise<ActionResult<...>>`.

- [ ] **Step 1: Escrever os testes de integração**

Criar `tests/integration/teams-actions.test.ts` com os helpers do padrão de Task 1. Testar contra as funções `*WithClient` (não as actions — actions usam `createClient()` de `@/lib/supabase/server` que precisa de cookies):

```ts
// ... helpers iguais aos de Task 1 ...
import {
  listTeamsWithClient, createTeamWithClient, addTeamMemberWithClient,
  removeTeamMemberWithClient, deleteTeamWithClient, resolveTeamMemberIdsWithClient,
} from '@/server/teams'

describe('teams server layer', () => {
  it('cria time, adiciona/remove membros, lista com nomes, resolve memberIds', async () => {
    const s = Date.now()
    await createConfirmedUser(`tsl-admin-${s}@teste.local`)
    const a = await signIn(`tsl-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(a, 'TSL Org')
    const { data: m } = await a.from('memberships').select('user_id').eq('organization_id', org.id).single()

    const team = await createTeamWithClient(a, org.id, 'Closers')
    await addTeamMemberWithClient(a, team.id, m!.user_id)

    const listed = await listTeamsWithClient(a, org.id)
    expect(listed).toHaveLength(1)
    expect(listed[0].members.map((x) => x.userId)).toEqual([m!.user_id])

    expect(await resolveTeamMemberIdsWithClient(a, team.id)).toEqual([m!.user_id])

    await removeTeamMemberWithClient(a, team.id, m!.user_id)
    expect((await listTeamsWithClient(a, org.id))[0].members).toEqual([])

    await deleteTeamWithClient(a, team.id)
    expect(await listTeamsWithClient(a, org.id)).toEqual([])
  }, 15_000)
})
```

- [ ] **Step 2: Rodar — deve falhar** (`Cannot find module '@/server/teams'`).

- [ ] **Step 3: Implementar `src/server/teams.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type TeamWithMembers = {
  id: string
  name: string
  members: { userId: string; name: string | null; email: string | null }[]
}

export async function listTeamsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<TeamWithMembers[]> {
  const { data, error } = await supabase
    .from('teams')
    .select('id, name, team_members(user_id, profiles(full_name, email))')
    .eq('organization_id', organizationId)
    .order('name')
  if (error) throw new Error('Não foi possível carregar as equipes.')
  return (data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    members: (t.team_members ?? []).map((tm) => ({
      userId: tm.user_id,
      name: tm.profiles?.full_name ?? null,
      email: tm.profiles?.email ?? null,
    })),
  }))
}

export async function createTeamWithClient(supabase: SupabaseClient<Database>, organizationId: string, name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Informe um nome para a equipe.')
  const { data, error } = await supabase
    .from('teams').insert({ organization_id: organizationId, name: trimmed }).select('id, name').single()
  if (error) throw new Error(error.code === '23505' ? 'Já existe uma equipe com esse nome.' : 'Não foi possível criar a equipe.')
  return data
}

export async function renameTeamWithClient(supabase: SupabaseClient<Database>, teamId: string, name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Informe um nome para a equipe.')
  const { error } = await supabase.from('teams').update({ name: trimmed }).eq('id', teamId)
  if (error) throw new Error(error.code === '23505' ? 'Já existe uma equipe com esse nome.' : 'Não foi possível renomear a equipe.')
}

export async function deleteTeamWithClient(supabase: SupabaseClient<Database>, teamId: string) {
  const { error } = await supabase.from('teams').delete().eq('id', teamId)
  if (error) throw new Error('Não foi possível excluir a equipe.')
}

export async function addTeamMemberWithClient(supabase: SupabaseClient<Database>, teamId: string, userId: string) {
  const { error } = await supabase.from('team_members').insert({ team_id: teamId, user_id: userId })
  if (error) throw new Error(error.code === '23505' ? 'Esse usuário já está na equipe.' : 'Não foi possível adicionar o membro.')
}

export async function removeTeamMemberWithClient(supabase: SupabaseClient<Database>, teamId: string, userId: string) {
  const { error } = await supabase.from('team_members').delete().eq('team_id', teamId).eq('user_id', userId)
  if (error) throw new Error('Não foi possível remover o membro.')
}

export async function resolveTeamMemberIdsWithClient(supabase: SupabaseClient<Database>, teamId: string): Promise<string[]> {
  const { data, error } = await supabase.from('team_members').select('user_id').eq('team_id', teamId)
  if (error) throw new Error('Não foi possível carregar os membros da equipe.')
  return (data ?? []).map((r) => r.user_id)
}
```

- [ ] **Step 4: Implementar `src/server/teams.actions.ts`**

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createTeamWithClient, renameTeamWithClient, deleteTeamWithClient,
  addTeamMemberWithClient, removeTeamMemberWithClient,
} from './teams'
import type { ActionResult } from './action-result'

export async function createTeam(organizationId: string, name: string): Promise<ActionResult<{ id: string; name: string }>> {
  try {
    const supabase = await createClient()
    return { ok: true, data: await createTeamWithClient(supabase, organizationId, name) }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function renameTeam(teamId: string, name: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await renameTeamWithClient(supabase, teamId, name)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function deleteTeam(teamId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteTeamWithClient(supabase, teamId)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function addTeamMember(teamId: string, userId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await addTeamMemberWithClient(supabase, teamId, userId)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function removeTeamMember(teamId: string, userId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await removeTeamMemberWithClient(supabase, teamId, userId)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}
```

- [ ] **Step 5: Rodar o teste** — `npm run test -- tests/integration/teams-actions.test.ts` → PASS.
- [ ] **Step 6: `npm run build`** (foreground) → sem erros.
- [ ] **Step 7: Commit** — `git commit -m "feat: camada de servidor de equipes (CRUD + resolver memberIds)"`
- [ ] **Step 8: Atualizar memória de status.**

---

## Task 3: `/settings/teams` — UI de equipes

**Files:**
- Create: `src/app/(app)/settings/teams/page.tsx`
- Create: `src/components/settings/teams/teams-client.tsx`
- Create: `src/components/settings/teams/team-form-dialog.tsx`
- Create: `src/components/settings/teams/team-members-panel.tsx`
- Modify: `src/app/(app)/settings/page.tsx` (adicionar link, na seção "Vendas" ou uma nova seção "Equipes")
- Create: `tests/unit/teams-client.test.tsx`

**Interfaces:**
- Consumes: `listTeamsWithClient` (Task 2), actions de `teams.actions.ts`, `Database` types.
- Produces: rota `/settings/teams`.

- [ ] **Step 1: Ler o guia de páginas** — `node_modules/next/dist/docs/` (App Router pages / Server Components). Verificar assinatura de `params`/`searchParams` nessa versão (podem ser `Promise`).

- [ ] **Step 2: Escrever o teste de unidade do client**

`tests/unit/teams-client.test.tsx` — seguir o padrão de `tests/unit/settings-pipelines-client.test.tsx` (mesma família de componente). Mockar as actions com `vi.mock('@/server/teams.actions', ...)`. Testar: renderiza lista de equipes com contagem de membros; clicar "Nova equipe" abre o dialog; submeter chama `createTeam` e mostra erro quando `{ ok: false }`.

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TeamsClient } from '@/components/settings/teams/teams-client'

vi.mock('@/server/teams.actions', () => ({
  createTeam: vi.fn().mockResolvedValue({ ok: true, data: { id: 't2', name: 'Novo' } }),
  renameTeam: vi.fn(), deleteTeam: vi.fn(), addTeamMember: vi.fn(), removeTeamMember: vi.fn(),
}))

const TEAMS = [{ id: 't1', name: 'Closers', members: [{ userId: 'u1', name: 'Ana', email: 'a@x.com' }] }]
const ORG_MEMBERS = [{ userId: 'u1', name: 'Ana', email: 'a@x.com' }, { userId: 'u2', name: 'Bia', email: 'b@x.com' }]

describe('TeamsClient', () => {
  it('lista equipes e abre o dialog de criação', async () => {
    render(<TeamsClient organizationId="o1" teams={TEAMS} orgMembers={ORG_MEMBERS} />)
    expect(screen.getByText('Closers')).toBeInTheDocument()
    expect(screen.getByText('1 membro')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /nova equipe/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
```

- [ ] **Step 3: Rodar — deve falhar.**

- [ ] **Step 4: Implementar `page.tsx`** (Server Component)

Padrão de `src/app/(app)/settings/page.tsx`: resolver `user` + primeira membership. Se `role` não for `admin`/`gestor`, renderizar um aviso "Você não tem acesso a esta área." Senão: `listTeamsWithClient(supabase, organizationId)` + carregar os membros da org (`memberships` join `profiles`) para o painel de adição. Passar tudo para `<TeamsClient />`.

- [ ] **Step 5: Implementar os 3 componentes client**

- `teams-client.tsx` (`'use client'`): estado local da lista, card por equipe (nome, "N membro(s)", botões renomear/excluir), botão "Nova equipe". Cada card expande o `<TeamMembersPanel />`. Chama as actions e verifica `result.ok` (nunca try/catch). Usa `useRouter().refresh()` após sucesso.
- `team-form-dialog.tsx`: dialog do Radix (padrão dos outros dialogs do projeto, ver `src/components/settings/` existentes) com um input de nome; modo criar/renomear.
- `team-members-panel.tsx`: lista de membros atuais com botão remover + um `<select>`/combobox dos `orgMembers` ainda não no time com botão adicionar.

Tokens do design system; nenhuma cor ad-hoc. Copy em português comercial claro.

- [ ] **Step 6: Adicionar o link em `settings/page.tsx`** — nova `<section>`:

```tsx
{(membership?.role === 'admin' || membership?.role === 'gestor') && (
  <section>
    <h2 className="mb-3 text-sm font-semibold text-gray-700">Equipes</h2>
    <Link href="/settings/teams" className="text-sm text-accent hover:underline">Gerenciar equipes</Link>
  </section>
)}
```

- [ ] **Step 7: Rodar testes** — `npm run test -- tests/unit/teams-client.test.tsx` → PASS.
- [ ] **Step 8: `npm run build`** → sem erros.
- [ ] **Step 9: Commit** — `git commit -m "feat: UI de gerenciamento de equipes em /settings/teams"`
- [ ] **Step 10: Atualizar memória de status.**

---

## Task 4: Migration `pipeline_stages.probability` + `updateStageWithClient`

**Files:**
- Create: `supabase/migrations/<ts>_pipeline_stage_probability.sql`
- Modify: `src/server/pipelines.ts` (`updateStageWithClient`, `createStageWithClient`, `StageInput`)
- Modify: `src/server/pipelines.actions.ts` (`updateStage` signature)
- Modify: `src/types/database.types.ts` (regenerado)
- Create: `tests/integration/pipeline-stage-probability.test.ts`

**Interfaces:**
- Produces: coluna `pipeline_stages.probability integer` (nullable, 0–100); `updateStageWithClient` aceita `probability?: number | null`.

- [ ] **Step 1: Migration**

```sql
alter table pipeline_stages
  add column probability integer
  check (probability is null or (probability between 0 and 100));
```

- [ ] **Step 2: Aplicar via `apply_migration` (`name: "pipeline_stage_probability"`) + regenerar tipos.**

- [ ] **Step 3: Teste de integração**

`tests/integration/pipeline-stage-probability.test.ts` — seguir `tests/integration/pipeline-stages-management.test.ts`. Verificar: criar etapa com `probability: 30`; `updateStageWithClient(s, stageId, { probability: 75 })` grava; `probability: 150` é rejeitado pelo check; `probability: null` limpa.

- [ ] **Step 4: Rodar — falha** (coluna não existe no tipo / função não aceita).

- [ ] **Step 5: Estender `pipelines.ts`**

Em `updateStageWithClient`, ampliar o tipo do `input`:

```ts
export async function updateStageWithClient(
  supabase: SupabaseClient<Database>,
  stageId: string,
  input: Partial<{ name: string; stage_type: StageType; position: number; probability: number | null }>
) {
  const { data, error } = await supabase.from('pipeline_stages').update(input).eq('id', stageId).select().single()
  if (error) throw new Error(error.message)
  return data
}
```

Em `createStageWithClient`, aceitar `probability?: number | null` opcional e incluir no insert quando fornecido. Atualizar `StageInput` para `{ name: string; stage_type?: StageType; probability?: number | null }` e propagar em `createPipelineWithClient` (`stagesPayload`).

- [ ] **Step 6: Atualizar `pipelines.actions.ts`** — a assinatura de `updateStage` (o `input` `Partial<{...}>` ganha `probability?: number | null`).

- [ ] **Step 7: Rodar teste** → PASS. **Step 8:** `npm run build` → sem erro (checar chamadas existentes de `createPipelineWithClient` no onboarding).
- [ ] **Step 9: Commit** — `git commit -m "feat: probabilidade por etapa de pipeline (coluna + updateStage)"`
- [ ] **Step 10: Atualizar memória de status.**

---

## Task 5: `/settings/pipelines` — campo de probabilidade por etapa

**Files:**
- Modify: `src/components/settings/` — o client de gestão de etapas (localizar: `grep -rl "stage_type" src/components/settings`; provável `settings-pipelines-client.tsx` ou similar — confirmar pelo teste `tests/unit/settings-pipelines-client.test.tsx`)
- Modify: `tests/unit/settings-pipelines-client.test.tsx` (adicionar caso)

**Interfaces:**
- Consumes: `updateStage` / `createStage` actions (Task 4).

- [ ] **Step 1: Localizar o componente e ler o teste existente.**

- [ ] **Step 2: Adicionar um caso ao teste** — editar a probabilidade de uma etapa dispara `updateStage(stageId, { probability: 40 })`; valor fora de 0–100 é bloqueado na UI (input `type="number"` `min={0}` `max={100}`); campo vazio manda `probability: null`.

- [ ] **Step 3: Rodar — falha.**

- [ ] **Step 4: Implementar** — cada linha de etapa ganha um `<input type="number" min={0} max={100}>` "Prob. (%)" ao lado de nome/tipo. `onBlur` (ou no submit da linha) chama `updateStage`. Ao **criar** etapa, sugerir default: `stage_type === 'won'` → 100, `'lost'` → 0, `'open'` → 20 (só preenche o input; o usuário pode mudar antes de salvar). Verificar `result.ok`.

- [ ] **Step 5: Rodar testes** → PASS. **Step 6:** `npm run build`. **Step 7:** Commit — `git commit -m "feat: editar probabilidade por etapa em /settings/pipelines"`. **Step 8:** memória.

---

## Task 6: Migration `deal_stage_history` + trigger

**Files:**
- Create: `supabase/migrations/<ts>_deal_stage_history.sql`
- Modify: `src/types/database.types.ts`
- Create: `tests/integration/deal-stage-history.test.ts`

**Interfaces:**
- Produces: tabela `deal_stage_history(id, organization_id, deal_id, stage_id, stage_type, entered_at, left_at, duration_seconds, created_at)`; trigger `manage_deal_stage_history()`.

- [ ] **Step 1: Migration**

```sql
create table deal_stage_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  deal_id uuid not null references deals(id) on delete cascade,
  stage_id uuid not null references pipeline_stages(id) on delete restrict,
  stage_type pipeline_stage_type not null,
  entered_at timestamptz not null,
  left_at timestamptz,
  duration_seconds bigint generated always as (
    case when left_at is null then null
         else extract(epoch from (left_at - entered_at))::bigint end
  ) stored,
  created_at timestamptz not null default now()
);
create index deal_stage_history_deal_id_idx on deal_stage_history (deal_id, entered_at);
create index deal_stage_history_org_stage_idx on deal_stage_history (organization_id, stage_id);

alter table deal_stage_history enable row level security;
create policy "deal_stage_history_select_org" on deal_stage_history
  for select using (organization_id in (select public.user_organization_ids()));
-- sem policy de escrita: só o trigger (security definer) escreve

create function public.manage_deal_stage_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  st pipeline_stage_type;
begin
  if TG_OP = 'INSERT' then
    select stage_type into st from pipeline_stages where id = new.stage_id;
    insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at)
    values (new.organization_id, new.id, new.stage_id, coalesce(st, 'open'), new.created_at);
    return new;
  end if;

  if new.stage_id is distinct from old.stage_id then
    update deal_stage_history
      set left_at = now()
      where deal_id = new.id and left_at is null;
    select stage_type into st from pipeline_stages where id = new.stage_id;
    insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at)
    values (new.organization_id, new.id, new.stage_id, coalesce(st, 'open'), now());
  end if;

  return new;
end;
$$;

create trigger deal_stage_history_manage
  after insert or update of stage_id on deals
  for each row execute function public.manage_deal_stage_history();
```

- [ ] **Step 2: Aplicar (`name: "deal_stage_history"`) + regenerar tipos.**

- [ ] **Step 3: Teste de integração**

`tests/integration/deal-stage-history.test.ts` (padrão de `tests/integration/deals-stage-entered-at.test.ts`):

```ts
describe('deal_stage_history — trigger', () => {
  it('INSERT cria linha inicial aberta; mudar etapa fecha a anterior e abre nova; mudar outra coluna não cria linha', async () => {
    const s = Date.now()
    await createConfirmedUser(`dsh-${s}@teste.local`)
    const c = await signIn(`dsh-${s}@teste.local`)
    const org = await createOrganizationWithClient(c, 'DSH Org')
    const { data: p } = await c.from('pipelines').insert({ organization_id: org.id, name: 'P' }).select().single()
    const { data: s1 } = await c.from('pipeline_stages').insert({ pipeline_id: p!.id, name: 'A', position: 0, stage_type: 'open' }).select().single()
    const { data: s2 } = await c.from('pipeline_stages').insert({ pipeline_id: p!.id, name: 'B', position: 1, stage_type: 'open' }).select().single()
    const { data: ct } = await c.from('contacts').insert({ organization_id: org.id, name: 'C' }).select().single()
    const { data: deal } = await c.from('deals').insert({
      organization_id: org.id, pipeline_id: p!.id, stage_id: s1!.id, title: 'D', contact_id: ct!.id,
    }).select().single()

    let { data: h } = await c.from('deal_stage_history').select('*').eq('deal_id', deal!.id).order('entered_at')
    expect(h).toHaveLength(1)
    expect(h![0].stage_id).toBe(s1!.id)
    expect(h![0].left_at).toBeNull()

    await c.from('deals').update({ title: 'D2' }).eq('id', deal!.id)
    ;({ data: h } = await c.from('deal_stage_history').select('*').eq('deal_id', deal!.id))
    expect(h).toHaveLength(1) // título não conta

    await c.from('deals').update({ stage_id: s2!.id }).eq('id', deal!.id)
    ;({ data: h } = await c.from('deal_stage_history').select('*').eq('deal_id', deal!.id).order('entered_at'))
    expect(h).toHaveLength(2)
    expect(h![0].left_at).not.toBeNull()
    expect(h![0].duration_seconds).not.toBeNull()
    expect(h![1].stage_id).toBe(s2!.id)
    expect(h![1].left_at).toBeNull()
  }, 15_000)

  it('org A não lê deal_stage_history da org B', async () => {
    // ... criar deal na org B, confirmar select vazio pelo cliente da org A
  })
})
```

- [ ] **Step 4: Rodar** → PASS. **Step 5:** Commit — `git commit -m "feat: deal_stage_history + trigger de transições de etapa"`. **Step 6:** memória.

---

## Task 7: Migration de backfill de `deal_stage_history`

**Files:**
- Create: `supabase/migrations/<ts>_deal_stage_history_backfill.sql`
- Create: `tests/integration/deal-stage-history-backfill.test.ts`

**Interfaces:**
- Consumes: `deal_stage_history` (Task 6), `activity_log` eventos `stage_changed`.

- [ ] **Step 1: Escrever a migration de backfill** (arquivo separado — não mistura com a DDL de Task 6)

```sql
-- Reconstrução APROXIMADA do histórico de etapas de negócios criados antes da Fase 7, a partir dos
-- eventos 'stage_changed' de activity_log (payload->>'old_value' / 'new_value' = ids de etapa).
-- Só roda para deals que ainda não têm nenhuma linha em deal_stage_history (idempotente).
do $$
declare
  d record;
  ev record;
  prev_stage uuid;
  prev_time timestamptz;
  st pipeline_stage_type;
begin
  for d in select * from deals where id not in (select distinct deal_id from deal_stage_history) loop
    prev_stage := null;
    prev_time := d.created_at;

    for ev in
      select (payload->>'old_value')::uuid as old_value, (payload->>'new_value')::uuid as new_value, created_at
      from activity_log
      where record_type = 'deal' and record_id = d.id and event_type = 'stage_changed'
      order by created_at
    loop
      if prev_stage is null then
        prev_stage := ev.old_value;
      end if;
      -- fecha o período na etapa anterior
      if prev_stage is not null and exists (select 1 from pipeline_stages where id = prev_stage) then
        select stage_type into st from pipeline_stages where id = prev_stage;
        insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at, left_at)
        values (d.organization_id, d.id, prev_stage, coalesce(st, 'open'), prev_time, ev.created_at);
      end if;
      prev_stage := ev.new_value;
      prev_time := ev.created_at;
    end loop;

    -- período aberto na etapa final (ou única, se não houve nenhum evento)
    if prev_stage is null then
      prev_stage := d.stage_id;
    end if;
    if exists (select 1 from pipeline_stages where id = prev_stage) then
      select stage_type into st from pipeline_stages where id = prev_stage;
      insert into deal_stage_history (organization_id, deal_id, stage_id, stage_type, entered_at, left_at)
      values (d.organization_id, d.id, prev_stage, coalesce(st, 'open'), prev_time, null);
    end if;
  end loop;
end $$;
```

- [ ] **Step 2: Teste de integração** — cria um deal, insere manualmente (via `admin`) 2 eventos `stage_changed` em `activity_log` com timestamps controlados, apaga as linhas de `deal_stage_history` que o trigger de Task 6 gerou, roda o bloco de backfill via `admin.rpc`/`execute_sql` do MCP **ou** re-testa a lógica extraindo-a: mais simples — testar que, para um deal com N eventos, o backfill produz N+1 linhas encadeadas (a última aberta) e um deal sem eventos produz 1 linha aberta em `created_at`.

  Como rodar o bloco `do $$` de novo num teste é awkward, a abordagem recomendada: no teste, montar o cenário com `admin`, apagar `deal_stage_history` do deal, chamar `mcp__supabase__execute_sql` com o **corpo** do backfill limitado ao deal (`where d.id = '<id>'`), e conferir o resultado. Se o subagente não tiver o MCP, aceitar cobrir só via a asserção do trigger (Task 6) + revisão manual do SQL, e registrar como débito de teste.

- [ ] **Step 3: Aplicar a migration** (`name: "deal_stage_history_backfill"`). Conferir com um `select count(*) from deal_stage_history` antes/depois via `execute_sql`.

- [ ] **Step 4: Rodar suíte** relacionada → PASS. **Step 5:** Commit — `git commit -m "feat: backfill aproximado de deal_stage_history a partir de activity_log"`. **Step 6:** memória.

---

## Task 8: Migrations `goal_metric` + `goals`

**Files:**
- Create: `supabase/migrations/<ts>_goal_metric_enum.sql`
- Create: `supabase/migrations/<ts+1>_goals.sql`
- Modify: `src/types/database.types.ts`
- Create: `tests/integration/goals-schema.test.ts`

**Interfaces:**
- Produces: enum `goal_metric ('revenue_won','deals_won','deals_created','meetings_held','activities_logged')`; tabela `goals`; triggers `enforce_goal_authorship()` e (mesmo trigger) validação de `team_id`/`user_id` ∈ org.

- [ ] **Step 1: Migration do enum (arquivo isolado)**

```sql
create type goal_metric as enum (
  'revenue_won', 'deals_won', 'deals_created', 'meetings_held', 'activities_logged'
);
```

- [ ] **Step 2: Migration de `goals` (arquivo seguinte)**

```sql
create table goals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  metric goal_metric not null,
  target_value numeric not null check (target_value > 0),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  scope_type text not null check (scope_type in ('organization', 'team', 'user')),
  team_id uuid references teams(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint goals_scope_shape check (
    (scope_type = 'organization' and team_id is null and user_id is null) or
    (scope_type = 'team' and team_id is not null and user_id is null) or
    (scope_type = 'user' and user_id is not null and team_id is null)
  )
);
create index goals_organization_id_idx on goals (organization_id);

alter table goals enable row level security;
create policy "goals_select_org" on goals
  for select using (organization_id in (select public.user_organization_ids()));
create policy "goals_insert_org" on goals
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "goals_update_org" on goals
  for update using (organization_id in (select public.user_organization_ids()));
create policy "goals_delete_org" on goals
  for delete using (organization_id in (select public.user_organization_ids()));

-- Só admin/gestor da org escrevem metas; valida também que team_id/user_id pertencem à org.
create function public.enforce_goal_authorship()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role membership_role;
  row_org uuid;
begin
  row_org := coalesce(new.organization_id, old.organization_id);
  select role into actor_role from memberships
    where organization_id = row_org and user_id = auth.uid();
  if actor_role is null or actor_role not in ('admin', 'gestor') then
    raise exception 'Apenas administradores e gestores podem gerenciar metas';
  end if;

  if TG_OP <> 'DELETE' then
    if new.team_id is not null and not exists (
      select 1 from teams where id = new.team_id and organization_id = new.organization_id
    ) then
      raise exception 'Equipe não pertence a esta organização';
    end if;
    if new.user_id is not null and not exists (
      select 1 from memberships where user_id = new.user_id and organization_id = new.organization_id
    ) then
      raise exception 'Usuário não pertence a esta organização';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger goals_enforce_authorship
  before insert or update or delete on goals
  for each row execute function public.enforce_goal_authorship();
```

- [ ] **Step 3: Aplicar as duas migrations (na ordem) + regenerar tipos.**

- [ ] **Step 4: Teste de integração** `tests/integration/goals-schema.test.ts`:

```ts
describe('goals — RLS + trigger de autorização', () => {
  it('vendedor não cria meta; gestor cria; check de escopo; org A não lê meta da org B', async () => {
    const s = Date.now()
    await createConfirmedUser(`goal-admin-${s}@teste.local`)
    const a = await signIn(`goal-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(a, 'Goal Org')
    const { data: mA } = await a.from('memberships').select('user_id').eq('organization_id', org.id).single()

    // vendedor da mesma org
    const vendUser = await createConfirmedUser(`goal-vend-${s}@teste.local`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: vendUser.id, role: 'vendedor' })
    const v = await signIn(`goal-vend-${s}@teste.local`)

    const base = {
      organization_id: org.id, metric: 'revenue_won' as const, target_value: 10000,
      period_start: '2026-09-01', period_end: '2026-09-30', scope_type: 'organization' as const,
    }
    const { error: vendErr } = await v.from('goals').insert(base)
    expect(vendErr?.message ?? '').toMatch(/administradores e gestores/)

    const { data: created, error: adminErr } = await a.from('goals').insert({ ...base, created_by: mA!.user_id }).select().single()
    expect(adminErr).toBeNull()
    expect(created).toBeTruthy()

    // check de shape: scope_type user sem user_id
    const { error: shapeErr } = await a.from('goals').insert({ ...base, scope_type: 'user' })
    expect(shapeErr).not.toBeNull()

    // org B não lê
    await createConfirmedUser(`goal-b-${s}@teste.local`)
    const b = await signIn(`goal-b-${s}@teste.local`)
    await createOrganizationWithClient(b, 'Goal Org B')
    const { data: seenByB } = await b.from('goals').select('id').eq('id', created!.id)
    expect(seenByB).toEqual([])
  }, 20_000)
})
```

- [ ] **Step 5: Rodar** → PASS. **Step 6:** Commit — `git commit -m "feat: migrations de metas (goal_metric + goals + trigger de autorização)"`. **Step 7:** memória.

---

## Task 9: `src/lib/reports/shared.ts` — helpers puros

**Files:**
- Create: `src/lib/reports/shared.ts`
- Create: `tests/unit/reports-shared.test.ts`

**Interfaces:**
- Produces (tipos e funções que TODAS as tasks 10–29 consomem):

```ts
export type ReportPeriod = { start: Date; end: Date }
export type ReportFilters = {
  period: ReportPeriod
  previousPeriod: ReportPeriod            // mesmo tamanho, imediatamente antes
  ownerIds: string[] | null               // null = sem filtro de dono (org toda); [] nunca ocorre
  pipelineId: string | null
  orgWide: boolean                        // false para vendedor/sdr
}
export type GoalMetric = 'revenue_won' | 'deals_won' | 'deals_created' | 'meetings_held' | 'activities_logged'

export function percentDelta(current: number, previous: number): number | null   // null se previous === 0
export function bucketByDay<T>(rows: T[], dateKey: (r: T) => string, range: ReportPeriod): { label: string; date: string; items: T[] }[]
export function bucketByWeek<T>(rows: T[], dateKey: (r: T) => string, range: ReportPeriod): { label: string; date: string; items: T[] }[]
export function bucketByMonth<T>(rows: T[], dateKey: (r: T) => string, range: ReportPeriod): { label: string; date: string; items: T[] }[]
export function effectiveProbability(dealProbability: number | null, stageProbability: number | null): number | null
export function conversionRate(numerator: number, denominator: number): number   // 0 se denominator === 0
export function averageCycleDays(closedDeals: { createdAt: string; closedAt: string | null }[]): number  // 0 se lista vazia
export function chooseBucket(range: ReportPeriod): 'day' | 'week' | 'month'       // <=31d dia, <=120d semana, senão mês
```

- [ ] **Step 1: Escrever os testes** `tests/unit/reports-shared.test.ts` (padrão de `tests/unit/dates.test.ts`):

```ts
import { describe, it, expect } from 'vitest'
import {
  percentDelta, conversionRate, effectiveProbability, averageCycleDays, chooseBucket, bucketByDay,
} from '@/lib/reports/shared'

describe('percentDelta', () => {
  it('calcula variação percentual', () => { expect(percentDelta(150, 100)).toBe(50) })
  it('queda', () => { expect(percentDelta(80, 100)).toBe(-20) })
  it('anterior zero → null (não Infinity)', () => { expect(percentDelta(50, 0)).toBeNull() })
  it('ambos zero → null', () => { expect(percentDelta(0, 0)).toBeNull() })
})

describe('conversionRate', () => {
  it('proporção 0–100', () => { expect(conversionRate(25, 100)).toBe(25) })
  it('denominador zero → 0, sem divisão por zero', () => { expect(conversionRate(5, 0)).toBe(0) })
})

describe('effectiveProbability', () => {
  it('usa a do negócio quando presente', () => { expect(effectiveProbability(70, 20)).toBe(70) })
  it('cai para a da etapa quando o negócio não tem', () => { expect(effectiveProbability(null, 20)).toBe(20) })
  it('null quando nenhuma existe', () => { expect(effectiveProbability(null, null)).toBeNull() })
  it('probabilidade 0 do negócio é respeitada (não cai para a etapa)', () => { expect(effectiveProbability(0, 50)).toBe(0) })
})

describe('averageCycleDays', () => {
  it('média de dias entre criação e fechamento', () => {
    expect(averageCycleDays([
      { createdAt: '2026-09-01T00:00:00Z', closedAt: '2026-09-11T00:00:00Z' },
      { createdAt: '2026-09-01T00:00:00Z', closedAt: '2026-09-05T00:00:00Z' },
    ])).toBe(7)
  })
  it('lista vazia → 0', () => { expect(averageCycleDays([])).toBe(0) })
  it('ignora negócios sem closedAt', () => {
    expect(averageCycleDays([{ createdAt: '2026-09-01T00:00:00Z', closedAt: null }])).toBe(0)
  })
})

describe('chooseBucket', () => {
  const d = (iso: string) => new Date(iso)
  it('<= 31 dias → dia', () => { expect(chooseBucket({ start: d('2026-09-01'), end: d('2026-09-20') })).toBe('day') })
  it('<= 120 dias → semana', () => { expect(chooseBucket({ start: d('2026-06-01'), end: d('2026-09-01') })).toBe('week') })
  it('> 120 dias → mês', () => { expect(chooseBucket({ start: d('2026-01-01'), end: d('2026-09-01') })).toBe('month') })
})

describe('bucketByDay', () => {
  it('agrupa por dia e preenche dias vazios no range', () => {
    const range = { start: new Date('2026-09-01T00:00:00'), end: new Date('2026-09-03T23:59:59') }
    const rows = [{ at: '2026-09-01T10:00:00' }, { at: '2026-09-01T15:00:00' }, { at: '2026-09-03T09:00:00' }]
    const out = bucketByDay(rows, (r) => r.at, range)
    expect(out.map((b) => b.items.length)).toEqual([2, 0, 1])
    expect(out).toHaveLength(3)
  })
})
```

- [ ] **Step 2: Rodar — falha.**

- [ ] **Step 3: Implementar `src/lib/reports/shared.ts`.** Notas de implementação:
  - `percentDelta`: `previous === 0 ? null : ((current - previous) / previous) * 100`, arredondar a 1 casa? Manter número exato; os testes usam valores inteiros. Retornar `Math.round(x * 10) / 10`.
  - datas: usar `getLocalDateISO` de `@/lib/dates` para chave de dia; semana começa segunda (mesmo critério de `summarizePersonalStats` — ver `src/lib/home.ts`); mês = `YYYY-MM`.
  - `averageCycleDays`: `(closedAt - createdAt) / 86400000`, média aritmética, `Math.round`.
  - `bucketBy*`: gerar todos os buckets do range (inclusive vazios), `label` legível pt-BR (`dd/mm`, `Sem. dd/mm`, `mmm/aa`).

- [ ] **Step 4: Rodar** → PASS. **Step 5:** `npm run build`. **Step 6:** Commit — `git commit -m "feat: helpers puros de agregação de relatórios (src/lib/reports/shared)"`. **Step 7:** memória.

---

## Task 10: `src/server/reports/filters.ts` — `resolveReportFilters`

**Files:**
- Create: `src/server/reports/filters.ts`
- Create: `tests/unit/report-filters.test.ts`

**Interfaces:**
- Consumes: `ReportFilters`, `ReportPeriod` de `src/lib/reports/shared.ts` (Task 9). `resolveTeamMemberIdsWithClient` de `@/server/teams` (Task 2).
- Produces:

```ts
export type RawReportSearchParams = Record<string, string | string[] | undefined>
export type ReportRole = 'admin' | 'gestor' | 'vendedor' | 'sdr' | 'visualizador'

export async function resolveReportFilters(
  supabase: SupabaseClient<Database>,
  searchParams: RawReportSearchParams,
  ctx: { viewerId: string; role: ReportRole },
  now?: Date,
): Promise<ReportFilters>
```

Regras:
- `period` presets: `7d`, `30d` (default), `90d`, `month` (mês corrente), `quarter` (trimestre corrente), `custom` (usa `from`/`to` `YYYY-MM-DD`; se inválido, cai para `30d`).
- `previousPeriod`: mesmo número de dias, terminando 1ms antes de `period.start`.
- Trava por papel: se `role` ∈ `{vendedor, sdr}` → `orgWide = false`, `ownerIds = [viewerId]`, ignora `owner`/`team` da querystring. Senão `orgWide = true`; `owner=<id>` → `ownerIds=[id]`; `team=<id>` → `ownerIds = await resolveTeamMemberIdsWithClient(supabase, id)` (se vazio, `ownerIds = ['__none__']` sentinela que nunca casa — para não "abrir" o filtro); sem nenhum → `ownerIds = null`.
- `pipelineId`: `pipeline=<id>` ou `null`.

- [ ] **Step 1: Testes** `tests/unit/report-filters.test.ts` — mockar o supabase client só para o caminho `team` (`vi.fn()` retornando `{ data: [{ user_id: 'u1' }, { user_id: 'u2' }] }`). Um `now` fixo (`new Date('2026-09-15T12:00:00')`).

```ts
it('default é 30 dias e orgWide para gestor', async () => {
  const f = await resolveReportFilters(fakeSupabase, {}, { viewerId: 'g1', role: 'gestor' }, NOW)
  expect(f.orgWide).toBe(true); expect(f.ownerIds).toBeNull()
  expect(Math.round((f.period.end.getTime() - f.period.start.getTime()) / 86400000)).toBe(30)
})
it('vendedor é travado nos próprios dados, ignorando owner/team da URL', async () => {
  const f = await resolveReportFilters(fakeSupabase, { owner: 'outro', team: 't1' }, { viewerId: 'v1', role: 'vendedor' }, NOW)
  expect(f.orgWide).toBe(false); expect(f.ownerIds).toEqual(['v1'])
})
it('filtro de equipe expande para os memberIds', async () => {
  const f = await resolveReportFilters(fakeSupabaseWithTeam, { team: 't1' }, { viewerId: 'g1', role: 'gestor' }, NOW)
  expect(f.ownerIds).toEqual(['u1', 'u2'])
})
it('period=month usa o mês corrente', async () => {
  const f = await resolveReportFilters(fakeSupabase, { period: 'month' }, { viewerId: 'g1', role: 'gestor' }, NOW)
  expect(f.period.start.getDate()).toBe(1)
})
it('custom inválido cai para 30d', async () => {
  const f = await resolveReportFilters(fakeSupabase, { period: 'custom', from: 'xx' }, { viewerId: 'g1', role: 'gestor' }, NOW)
  expect(Math.round((f.period.end.getTime() - f.period.start.getTime()) / 86400000)).toBe(30)
})
```

- [ ] **Step 2: Rodar — falha. Step 3: Implementar. Step 4: Rodar → PASS. Step 5: build. Step 6:** Commit — `git commit -m "feat: resolveReportFilters (presets de período + trava por papel + expansão de equipe)"`. **Step 7:** memória.

---

## Task 11: `src/server/goals.ts` — listagem visível + progresso

**Files:**
- Create: `src/server/goals.ts`
- Create: `tests/integration/goals-server.test.ts`

**Interfaces:**
- Consumes: `GoalMetric` (Task 9), `resolveTeamMemberIdsWithClient` (Task 2).
- Produces:

```ts
export type GoalScope = 'organization' | 'team' | 'user'
export type GoalRow = {
  id: string; metric: GoalMetric; targetValue: number
  periodStart: string; periodEnd: string
  scopeType: GoalScope; teamId: string | null; userId: string | null
  teamName: string | null; userName: string | null
}
export type GoalProgress = { current: number; target: number; pct: number; pace: number; onTrack: boolean }

export async function listGoalsForViewerWithClient(
  supabase: SupabaseClient<Database>,
  ctx: { organizationId: string; viewerId: string; role: ReportRole },
): Promise<GoalRow[]>

export async function computeGoalProgressWithClient(
  supabase: SupabaseClient<Database>,
  goal: GoalRow,
  now?: Date,
): Promise<GoalProgress>
```

- `listGoalsForViewerWithClient`: `admin`/`gestor`/`visualizador` → todas as metas da org. `vendedor`/`sdr` → metas `scope_type='user' and user_id=viewerId` ∪ `scope_type='team'` cujo time contém o viewer (`team_members`) ∪ `scope_type='organization'`.
- `computeGoalProgressWithClient`: resolve `ownerIds` do escopo (`user` → `[userId]`; `team` → `resolveTeamMemberIdsWithClient`; `organization` → `null`), roda a agregação da métrica no `[periodStart, periodEnd]`:
  - `revenue_won`: Σ `deals.value` com etapa `won` (join `pipeline_stages.stage_type`) e `closed_at` no período.
  - `deals_won`: count idem.
  - `deals_created`: count `deals` com `created_at` no período.
  - `meetings_held`: count `activities` `type='meeting'` com `occurred_at` no período.
  - `activities_logged`: count `activities` com `occurred_at` no período.
  - aplicar `.in('owner_id', ownerIds)` quando não-null.
  - `pace` = `target * min(1, decorrido/total)` onde `decorrido`/`total` em dias entre `periodStart` e `min(now, periodEnd)` / `periodStart..periodEnd`. `onTrack = current >= pace`. `pct = conversionRate(current, target)` (pode passar de 100 — não capar aqui, a UI decide).

- [ ] **Step 1: Testes de integração** `tests/integration/goals-server.test.ts` — criar org, 1 gestor + 1 vendedor, 1 time com o vendedor, inserir (via `admin`, bypassando o trigger de autorização) 3 metas (org / team / user-do-vendedor) + 1 meta user de outra pessoa. Inserir negócios ganhos e atividades no período. Asserções:
  - `listGoalsForViewerWithClient` como `gestor` → 4 metas; como `vendedor` → 3 (não vê a meta user de outra pessoa).
  - `computeGoalProgressWithClient` para a meta `revenue_won` de org → soma dos valores ganhos no período; `pct` e `onTrack` coerentes com um `now` fixo no meio do período.
  - meta de escopo `user` só conta os negócios daquele `owner_id`.

- [ ] **Step 2: Rodar — falha. Step 3: Implementar. Step 4: Rodar → PASS. Step 5: build. Step 6:** Commit — `git commit -m "feat: servidor de metas (listagem por papel + cálculo de progresso/ritmo)"`. **Step 7:** memória.

---

## Task 12: `src/server/goals.actions.ts`

**Files:**
- Create: `src/server/goals.actions.ts`
- Create: `tests/integration/goals-actions.test.ts`

**Interfaces:**
- Consumes: nada novo além do padrão de `*.actions.ts`.
- Produces: `createGoal(input)`, `updateGoal(goalId, input)`, `deleteGoal(goalId)` → `ActionResult`.

```ts
export type GoalInput = {
  organizationId: string
  metric: GoalMetric
  targetValue: number
  periodStart: string   // YYYY-MM-DD
  periodEnd: string
  scopeType: 'organization' | 'team' | 'user'
  teamId?: string | null
  userId?: string | null
}
```

- `createGoalWithClient(supabase, input, createdBy)` em `goals.ts` (função pura — valida shape: `targetValue > 0`, `periodEnd >= periodStart`, coerência escopo↔team/user; monta o insert). A action lê `auth.getUser()` para `created_by` e chama a função pura; erro do trigger (`Apenas administradores...`) vira `{ ok: false, message }`.

- [ ] **Step 1: Teste de integração** — `vendedor` logado chamando `createGoalWithClient` (com o client do vendedor) → lança/`{ok:false}` (trigger). `gestor` → cria. `updateGoalWithClient` muda `target_value`. `deleteGoalWithClient` remove. Validação de shape rejeita `periodEnd < periodStart` **antes** de ir ao banco.
  > Nota: as actions em si usam `createClient()` (cookies) — testar as funções `*WithClient` com clientes reais logados, como nas outras tasks.

- [ ] **Step 2–4:** falha → implementar `createGoalWithClient`/`updateGoalWithClient`/`deleteGoalWithClient` em `goals.ts` + wrappers em `goals.actions.ts` → PASS.
- [ ] **Step 5: build. Step 6:** Commit — `git commit -m "feat: server actions de metas (criar/editar/excluir)"`. **Step 7:** memória.

---

## Task 13: `/goals` — página + componentes + nav

**Files:**
- Create: `src/app/(app)/goals/page.tsx`
- Create: `src/app/(app)/goals/loading.tsx`
- Create: `src/components/goals/goals-client.tsx`
- Create: `src/components/goals/goal-card.tsx`
- Create: `src/components/goals/goal-form-dialog.tsx`
- Modify: `src/components/layout/nav-items.ts` (item "Metas", ícone `Target`, após "Relatórios")
- Modify: `src/components/layout/command-palette.tsx` ("Ir para Metas" + "Criar meta")
- Create: `tests/unit/goal-card.test.tsx`, `tests/unit/goals-client.test.tsx`

**Interfaces:**
- Consumes: `listGoalsForViewerWithClient`, `computeGoalProgressWithClient` (Task 11); actions de Task 12; `TeamWithMembers` (Task 2).

- [ ] **Step 1: Ler `node_modules/next/dist/docs/` sobre `loading.tsx` / streaming nessa versão.**

- [ ] **Step 2: Testes de unidade**
  - `goal-card.test.tsx`: dado `{ metric:'revenue_won', progress:{ current:7400, target:10000, pct:74, pace:6000, onTrack:true } }`, renderiza "74%", rótulo "Receita ganha", período formatado, selo "no ritmo". `onTrack:false` → selo "atrás do ritmo". `pct > 100` → barra capada em 100% mas texto mostra o valor real.
  - `goals-client.test.tsx`: papel `gestor` mostra botão "Nova meta"; papel `vendedor` não. Submeter o form chama `createGoal`; `{ ok:false }` mostra a mensagem.

- [ ] **Step 3: Rodar — falha.**

- [ ] **Step 4: `page.tsx`** — resolver `user` + membership (`organization_id`, `role`). `listGoalsForViewerWithClient` + `Promise.all` de `computeGoalProgressWithClient` por meta. Carregar `listTeamsWithClient` + membros da org (para o form). Passar `role` para o client. Ordenar metas: em andamento primeiro (por `periodEnd` asc), depois encerradas.

- [ ] **Step 5: Componentes**
  - `goal-card.tsx` (client): rótulo pt-BR da métrica (mapa `{ revenue_won: 'Receita ganha', deals_won: 'Negócios ganhos', deals_created: 'Negócios criados', meetings_held: 'Reuniões realizadas', activities_logged: 'Atividades registradas' }`), formato de valor (moeda para `revenue_won`, inteiro para o resto — usar `Intl.NumberFormat('pt-BR', ...)`), barra de progresso (token `--accent`), selo ritmo, escopo ("Organização" / nome do time / nome da pessoa), `<TimeSeries />` mini do acumulado (opcional nesta task — pode ser um sparkline simples; se custar, deixar como TODO explícito de Task pós-relatórios). **Decisão:** incluir só a barra + números nesta task; o mini-gráfico do acumulado entra depois que `<TimeSeries />` existir (Task 14) — adicionar aqui um `children` slot e ligar na Task 14.
  - `goal-form-dialog.tsx` (client): selects de métrica, escopo (organização/equipe/usuário → mostra o select correspondente), inputs de alvo e datas (period_start/period_end). Chama `createGoal`/`updateGoal`, verifica `result.ok`, `router.refresh()`.
  - `goals-client.tsx` (client): grid de `<GoalCard>`, botão "Nova meta" só se `role ∈ {admin,gestor}`, ações editar/excluir por card (só para esses papéis).

- [ ] **Step 6: Nav + command palette** — `{ label: 'Metas', href: '/goals', icon: Target }` em `NAV_ITEMS` logo após "Relatórios". Na command palette, comando de navegação "Metas" e ação "Criar meta" (abre `/goals?new=1` — o client abre o dialog quando `?new=1`).

- [ ] **Step 7: `loading.tsx`** — grid de skeletons de card.

- [ ] **Step 8: Rodar testes** → PASS. **Step 9:** `npm run build`. **Step 10:** Commit — `git commit -m "feat: página de metas (/goals) com progresso, ritmo e CRUD"`. **Step 11:** memória.

---

## Task 14: shadcn `chart` + wrappers de gráfico

**Files:**
- Create: `src/components/ui/chart.tsx` (via CLI)
- Create: `src/components/reports/charts/time-series.tsx`
- Create: `src/components/reports/charts/funnel-chart.tsx`
- Create: `src/components/reports/charts/stacked-value-bar.tsx`
- Create: `src/components/reports/charts/grouped-bar.tsx`
- Modify: `package.json` / lockfile (recharts entra como dependência transitiva do bloco chart)
- Create: `tests/unit/report-charts.test.tsx`
- Modify: `src/components/goals/goal-card.tsx` (ligar o mini `<TimeSeries />` no slot deixado na Task 13)

**Interfaces:**
- Produces:

```ts
// time-series.tsx
export function TimeSeries(props: {
  data: { label: string; value: number }[]
  valueFormat?: (n: number) => string
  height?: number
  ariaLabel: string
}): JSX.Element

// funnel-chart.tsx
export function FunnelChart(props: {
  steps: { label: string; count: number; pctOfTop: number; dropoffPct: number | null }[]
  ariaLabel: string
}): JSX.Element

// stacked-value-bar.tsx — uma barra horizontal única segmentada por etapa
export function StackedValueBar(props: {
  segments: { label: string; value: number }[]
  valueFormat: (n: number) => string
  ariaLabel: string
}): JSX.Element

// grouped-bar.tsx — barras agrupadas (ex.: previsto vs. fechado por mês)
export function GroupedBar(props: {
  groups: { label: string; series: { name: string; value: number }[] }[]
  valueFormat: (n: number) => string
  ariaLabel: string
}): JSX.Element
```

- [ ] **Step 1: Instalar o bloco chart** — `npx shadcn@latest add chart` (o projeto já tem `shadcn` como dep; `--base radix` já configurado em `components.json`). Confirmar que `src/components/ui/chart.tsx` foi criado e `recharts` entrou no `package.json`. Rodar `npm install` se necessário.

- [ ] **Step 2: Ler `src/app/globals.css`** — identificar os tokens `--chart-1..5` (o bloco chart do shadcn espera essas variáveis; se não existirem no `@theme inline`, adicioná-las derivando da paleta da marca já presente — sem cores ad-hoc novas, reusar `--accent` e tons neutros já definidos).

- [ ] **Step 3: Testes** `tests/unit/report-charts.test.tsx` — Recharts precisa de dimensões; usar `ResponsiveContainer` com `width`/`height` fixos em teste ou mockar `ResponsiveContainer`. Asserções mínimas: cada componente renderiza sem lançar e expõe o `aria-label` recebido; `FunnelChart` renderiza um nó de texto por step com o `count`.

- [ ] **Step 4: Rodar — falha.**

- [ ] **Step 5: Implementar os 4 wrappers** usando `ChartContainer`/`ChartTooltip` de `ui/chart.tsx` + primitivas Recharts (`BarChart`, `LineChart`/`AreaChart`). Todos `'use client'`. Formatação pt-BR via prop. Cores só dos tokens `--chart-*`/`--accent`. Acessibilidade: `role="img"` + `aria-label` no container; tabela visualmente oculta (`sr-only`) com os números para leitores de tela.

- [ ] **Step 6: Ligar `<TimeSeries />` no `goal-card.tsx`** — o card recebe `accumulativeSeries?: { label: string; value: number }[]` e, se presente, renderiza `<TimeSeries height={48} ... />` (a série vem de `computeGoalProgressWithClient` — estender essa função para também devolver `series` bucketizada; atualizar o tipo `GoalProgress` e o teste da Task 11 num commit pequeno aqui).

- [ ] **Step 7: Rodar testes** (incluindo os de Task 11/13 afetados) → PASS. **Step 8:** `npm run build`. **Step 9:** Commit — `git commit -m "feat: componentes de gráfico (shadcn chart + wrappers de relatório)"`. **Step 10:** memória.

---

## Task 15: `/reports` layout — barra de filtros + abas

**Files:**
- Create: `src/app/(app)/reports/layout.tsx`
- Create: `src/app/(app)/reports/loading.tsx`
- Create: `src/components/reports/report-filters.tsx`
- Create: `src/components/reports/report-tabs.tsx`
- Create: `src/components/reports/kpi-card.tsx`
- Create: `src/components/reports/empty-report.tsx`
- Modify: `src/app/(app)/reports/page.tsx` (por ora, só um placeholder que será substituído na Task 17 — manter compilando: renderiza `<EmptyReport>` "Selecione um período")
- Create: `tests/unit/report-filters-ui.test.tsx`, `tests/unit/report-tabs.test.tsx`

**Interfaces:**
- Consumes: `listTeamsWithClient` (Task 2), membros da org.
- Produces: layout compartilhado; `<KpiCard title value delta? hint? />`; `<EmptyReport title description />`.

- [ ] **Step 1: Ler `node_modules/next/dist/docs/`** sobre nested layouts + como ler `searchParams` num layout nessa versão (layouts **não** recebem `searchParams` no App Router — a barra de filtros é Client Component e lê `useSearchParams()`; o `layout.tsx` Server Component só carrega a lista de vendedores/equipes/pipelines uma vez).

- [ ] **Step 2: Testes**
  - `report-tabs.test.tsx`: renderiza os 7 links com os `href` certos; marca o ativo conforme `usePathname()` mockado.
  - `report-filters-ui.test.tsx`: papel `gestor` mostra selects de vendedor/equipe/pipeline; papel `vendedor` só mostra o seletor de período. Mudar o preset de período atualiza a querystring (`router.push` mockado). "custom" revela dois inputs de data.

- [ ] **Step 3: Rodar — falha.**

- [ ] **Step 4: Implementar**
  - `layout.tsx` (Server Component): resolve `user` + membership (`role`, `organization_id`). Carrega, só para papéis org-wide: `memberships` (vendedores) + `listTeamsWithClient` + `pipelines`. Renderiza `<ReportFilters role={...} sellers={...} teams={...} pipelines={...} />` e `<ReportTabs />` e `{children}`. Para `vendedor`/`sdr`, passa listas vazias e `role` — a barra some com os selects.
  - `report-filters.tsx` (`'use client'`): lê `useSearchParams()`, controla período (`select` de presets + 2 date inputs quando `custom`) e, se org-wide, selects de vendedor/equipe/pipeline. Ao mudar, `router.push('/reports/...' + novaQuery)` preservando o pathname atual (`usePathname()`).
  - `report-tabs.tsx` (`'use client'`): `<nav>` com `<Link>` para as 7 rotas, preservando a querystring atual; destaque via `usePathname()`.
  - `kpi-card.tsx`: título, valor grande, `delta` opcional (`number | null` → seta ↑/↓ + cor via token; `null` → "—"), `hint` opcional (texto pequeno, ex. "8 sem próxima atividade").
  - `empty-report.tsx`: reusar visual de `src/components/empty-states/placeholder-page.tsx`.
  - `loading.tsx`: skeletons de KPI + gráfico.

- [ ] **Step 5: Rodar testes** → PASS. **Step 6:** `npm run build`. **Step 7:** Commit — `git commit -m "feat: layout de /reports (barra de filtros + navegação de abas)"`. **Step 8:** memória.

---

## Tasks 16–29: os 7 relatórios (par lib + wiring)

Cada relatório = **2 tasks**: uma para a função pura em `src/lib/reports/<nome>.ts` (+ testes unitários), outra para `src/server/reports/<nome>.ts` + `page.tsx` + componente client + teste de integração. Padrão idêntico ao par das tasks 16/17 abaixo — repita para cada.

Ordem: Dashboard (16–17), Funil (18–19), Pipeline Analytics (20–21), Forecast (22–23), Vendedores (24–25), Origens (26–27), Perdas (28–29).

### Task 16: `src/lib/reports/dashboard.ts` (puro)

**Files:** Create `src/lib/reports/dashboard.ts`, `tests/unit/reports-dashboard.test.ts`

**Interfaces:**
- Consumes: `ReportFilters`, helpers de `shared.ts`.
- Produces:

```ts
export type DashboardDealRow = {
  id: string; value: number | null; createdAt: string; closedAt: string | null
  stageType: 'open' | 'won' | 'lost'; probability: number | null; stageProbability: number | null
}
export type DashboardActivityRow = { id: string; occurredAt: string }
export type DashboardResult = {
  kpis: {
    dealsCreated: number; dealsWon: number; dealsLost: number
    revenueWon: number; pipelineValue: number; averageTicket: number
    conversionRate: number; averageCycleDays: number; activities: number; weightedForecast: number
  }
  deltas: Record<keyof DashboardResult['kpis'], number | null>   // vs. previousPeriod
  revenueSeries: { label: string; value: number }[]              // receita ganha por bucket
}

export function computeDashboard(input: {
  current: { deals: DashboardDealRow[]; activities: DashboardActivityRow[] }
  previous: { deals: DashboardDealRow[]; activities: DashboardActivityRow[] }
  filters: ReportFilters
}): DashboardResult
```

Regras:
- `dealsCreated`: deals com `createdAt` no período.
- `dealsWon`/`dealsLost`: `stageType` + `closedAt` no período.
- `revenueWon`: Σ `value` dos won no período.
- `pipelineValue`: Σ `value` dos `open` (independente de data — snapshot; usar `current.deals` já traz só os relevantes — ver Task 17 sobre o SELECT).
- `averageTicket`: `revenueWon / dealsWon` (0 se `dealsWon===0`).
- `conversionRate`: `conversionRate(dealsWon, dealsWon + dealsLost)`.
- `averageCycleDays`: sobre os won no período.
- `weightedForecast`: Σ `value * effectiveProbability(...)/100` dos `open` (ignora os sem probabilidade efetiva).
- `deltas`: `percentDelta` de cada KPI vs. mesmo cálculo em `previous`.
- `revenueSeries`: `bucketBy<chooseBucket(period)>` dos won por `closedAt`, somando `value`.

- [ ] Steps: escrever testes (dataset fixo cobrindo período vazio, `dealsWon===0`, delta com previous 0) → falha → implementar → PASS → build → commit `feat: agregação pura do dashboard comercial` → memória.

### Task 17: `src/server/reports/dashboard.ts` + página + componente

**Files:** Create `src/server/reports/dashboard.ts`, `src/components/reports/dashboard/dashboard-view.tsx`; Modify `src/app/(app)/reports/page.tsx`; Create `tests/integration/reports-dashboard.test.ts`

**Interfaces:**
- Consumes: `computeDashboard` (Task 16), `resolveReportFilters` (Task 10).
- Produces: `getDashboardReportWithClient(supabase, filters, organizationId): Promise<DashboardResult>`.

Implementação de `getDashboardReportWithClient`:
- `deals` SELECT: `id, value, created_at, closed_at, probability, stage_id, pipeline_stages!inner(stage_type, probability, pipeline_id)`; filtrar por `organization_id`, `pipeline_id` se setado, `owner_id in ownerIds` se não-null. Trazer os deals **criados no período OU fechados no período OU abertos** (para cobrir `pipelineValue`/`weightedForecast` de abertos antigos): usar `.or('created_at.gte.<start>,closed_at.gte.<start>,closed_at.is.null')` combinado com o upper bound apropriado. Mapear para `DashboardDealRow` (`stageProbability = pipeline_stages.probability`).
- Repetir o SELECT com o range de `previousPeriod` (sem os abertos — só datas).
- `activities` SELECT: `id, occurred_at` no período (e no previous).
- Chamar `computeDashboard`.

`page.tsx` (`/reports` → Dashboard): resolver `user`+membership, `resolveReportFilters(supabase, await searchParams, { viewerId, role })`, `getDashboardReportWithClient`, renderizar `<DashboardView result={...} filters={...} />`. Se todos os KPIs zerados e séries vazias → `<EmptyReport title="Sem dados no período" ... />`.

`dashboard-view.tsx` (`'use client'`): grid de `<KpiCard>` (10 cards, cada um com o `delta`), `<TimeSeries>` de `revenueSeries`. Formatação moeda pt-BR para os monetários.

Teste de integração `tests/integration/reports-dashboard.test.ts`: org com 1 gestor + 1 vendedor; pipeline com etapa open/won/lost + `probability`; inserir negócios (alguns won no período, 1 lost, 1 open antigo com value) + atividades; `getDashboardReportWithClient` com filtros de gestor → confere `dealsWon`, `revenueWon`, `weightedForecast`, `conversionRate`. Com filtros travados de vendedor (via `resolveReportFilters` role `vendedor`) → só os números do próprio vendedor. Isolamento: org B não aparece.

- [ ] Steps: testes → falha → implementar servidor + página + componente → PASS → `npm run build` → commit `feat: relatório dashboard comercial (/reports)` → memória.

### Tasks 18–19: Funil de conversão (§42)

**Lib `src/lib/reports/funnel.ts`:**

```ts
export type FunnelStageRow = { stageId: string; stageName: string; position: number }
export type FunnelEntryRow = { dealId: string; stageId: string; enteredAt: string }
export type FunnelResult = {
  steps: { label: string; count: number; pctOfTop: number; dropoffPct: number | null }[]
}
export function computeFunnel(input: {
  stages: FunnelStageRow[]
  entries: FunnelEntryRow[]           // linhas de deal_stage_history com entered_at no período
  filters: ReportFilters
}): FunnelResult
```
- Para cada etapa (ordenada por `position`, excluindo `lost`), `count` = nº de **deals distintos** que entraram naquela etapa no período. `pctOfTop` = `count / count[0] * 100`. `dropoffPct` = `(1 - count[i]/count[i-1]) * 100` (null no primeiro).
- Teste: cenário 100→70→45→25→12 confere percentuais; período sem entradas → todos 0 sem divisão por zero.

**Server `src/server/reports/funnel.ts` + página:**
- `getFunnelReportWithClient`: precisa de um `pipelineId` — se `filters.pipelineId` for null, usar o primeiro pipeline da org (ordпо `created_at`). SELECT `pipeline_stages` do pipeline + SELECT `deal_stage_history` (`deal_id, stage_id, entered_at`) com `entered_at` no período, `organization_id`, e `deal_id in (deals do pipeline [e owner_id in ownerIds])` — fazer um SELECT de `deals` do pipeline primeiro para ter os ids (ou join). Mapear e chamar `computeFunnel`.
- `page.tsx` (`/reports/funnel`): idem padrão. Componente `funnel-view.tsx` usa `<FunnelChart>`.
- Integração: montar histórico movendo deals entre etapas, conferir contagens.

- [ ] Steps de cada uma: TDD → build → commit (`feat: agregação pura do funil` / `feat: relatório de funil de conversão`) → memória.

### Tasks 20–21: Pipeline Analytics (§43)

**Lib `src/lib/reports/pipeline.ts`:**

```ts
export type PipelineOpenDealRow = { id: string; value: number | null; stageId: string; stageEnteredAt: string }
export type PipelineHistoryRow = { stageId: string; durationSeconds: number | null }
export type PipelineResult = {
  stages: {
    stageId: string; stageName: string
    totalValue: number; dealCount: number
    avgDaysInStage: number            // dos períodos FECHADOS em deal_stage_history dessa etapa
    stuckCount: number                // open deals com > stuckThresholdDays sem mudar de etapa
  }[]
  stuckThresholdDays: number          // fixo: 14
}
export function computePipeline(input: {
  stages: { stageId: string; stageName: string; position: number; stageType: 'open'|'won'|'lost' }[]
  openDeals: PipelineOpenDealRow[]
  history: PipelineHistoryRow[]
  now: Date
}): PipelineResult
```
- Só etapas `open`. `totalValue`/`dealCount` dos `openDeals` na etapa. `avgDaysInStage` = média de `durationSeconds/86400` das linhas de `history` daquela etapa com `durationSeconds != null`. `stuckCount` = openDeals com `now - stageEnteredAt > 14d`.

**Server + página:** SELECT deals abertos (`id, value, stage_id, stage_entered_at`) do pipeline; SELECT `deal_stage_history` (`stage_id, duration_seconds`) `organization_id` + `deal_id in (deals do pipeline)` + `left_at is not null`. Componente `pipeline-view.tsx`: tabela + `<StackedValueBar>` de `totalValue` por etapa.

- [ ] Steps: TDD → build → commits (`feat: agregação pura de pipeline analytics` / `feat: relatório de pipeline analytics`) → memória.

### Tasks 22–23: Forecast (§44)

**Lib `src/lib/reports/forecast.ts`:**

```ts
export type ForecastDealRow = {
  id: string; value: number | null; ownerId: string | null
  stageType: 'open'|'won'|'lost'; closedAt: string | null
  expectedCloseDate: string | null
  probability: number | null; stageProbability: number | null
}
export type ForecastResult = {
  totals: { pipelineTotal: number; weighted: number; likely: number; closed: number }
  byOwner: { ownerId: string | null; pipelineTotal: number; weighted: number; closed: number }[]
  byMonth: { label: string; weighted: number; closed: number }[]   // por mês de expectedCloseDate / closedAt
  unprobabilized: number                                            // nº de open sem probabilidade efetiva
}
export function computeForecast(input: { deals: ForecastDealRow[]; filters: ReportFilters; ownerNames: Record<string,string> }): ForecastResult
```
- `pipelineTotal` = Σ value dos open. `weighted` = Σ value*effProb/100 dos open (effProb null → conta em `unprobabilized`, não soma). `likely` = Σ value dos open com effProb ≥ 50. `closed` = Σ value dos won com `closedAt` no período.
- `byMonth`: bucket por mês; `weighted` dos open por `expectedCloseDate` (open sem data → bucket "Sem data"), `closed` dos won por `closedAt`.

**Server + página:** SELECT deals do escopo: abertos (todos) + won com `closed_at` no período. Precisa de `pipeline_stages.probability`. `ownerNames` de `memberships`+`profiles`. Componente `forecast-view.tsx`: 4 `<KpiCard>` + tabela por vendedor + `<GroupedBar>` previsto vs. fechado por mês + aviso "N negócios sem probabilidade".

- [ ] Steps: TDD → build → commits (`feat: agregação pura de forecast` / `feat: relatório de forecast`) → memória.

### Tasks 24–25: Performance de vendedores (§45)

**Lib `src/lib/reports/sellers.ts`:**

```ts
export type SellersResult = {
  rows: {
    ownerId: string | null; ownerName: string
    opportunities: number      // deals abertos do vendedor
    pipelineValue: number
    sales: number              // deals won no período
    revenue: number
    conversionRate: number     // won / (won+lost) no período
    averageTicket: number
    activities: number         // no período
    averageCycleDays: number
    losses: number             // deals lost no período
  }[]
}
export function computeSellers(input: {
  deals: { ownerId: string|null; value: number|null; stageType: 'open'|'won'|'lost'; createdAt: string; closedAt: string|null }[]
  activities: { ownerId: string|null; occurredAt: string }[]
  ownerNames: Record<string,string>
  filters: ReportFilters
}): SellersResult
```
- Uma linha por `ownerId` presente nos dados (ou por todos os membros da org — Task 25 decide passar `ownerNames` com todos). "Não é só ranking": a tabela no componente é ordenável por qualquer coluna (client-side), sem destaque de pódio.

**Server + página:** SELECT deals do escopo (abertos + fechados no período) e activities no período; `ownerNames` de todos os membros. `sellers-view.tsx`: tabela ordenável (client state de `sortKey`/`sortDir`).

- [ ] Steps: TDD → build → commits (`feat: agregação pura de performance de vendedores` / `feat: relatório de performance de vendedores`) → memória.

### Tasks 26–27: Relatório de origens (§46)

**Lib `src/lib/reports/sources.ts`:**

```ts
export type SourcesResult = {
  rows: {
    source: string             // 'Sem origem' quando null
    leads: number
    opportunities: number      // deals com essa origem criados no período
    won: number
    revenue: number
    conversionRate: number     // won / opportunities
    averageTicket: number
    campaigns: { campaign: string; leads: number }[]   // só quando há leads.campaign
  }[]
}
export function computeSources(input: {
  leads: { source: string|null; campaign: string|null; createdAt: string }[]
  deals: { source: string|null; value: number|null; stageType: 'open'|'won'|'lost'; createdAt: string; closedAt: string|null }[]
  filters: ReportFilters
}): SourcesResult
```
- Agrupar por `source` normalizada (trim; null/'' → 'Sem origem'). `leads` = leads com `createdAt` no período. `opportunities` = deals criados no período. `won`/`revenue` = won com `closedAt` no período. `campaigns` só populado quando há leads com `campaign`.
- Nota: `deals` não filtra por `owner_id` de `leads` — origens é sobre a origem, mas ainda respeita `filters.ownerIds` nos deals e nos leads (via `owner_id`).

**Server + página:** SELECT `leads` (`source, campaign, created_at, owner_id`) e `deals` (`source, value, created_at, closed_at, owner_id, pipeline_stages(stage_type)`), ambos no período + `owner_id in ownerIds` se aplicável. `sources-view.tsx`: tabela com linha expansível por campanha.

- [ ] Steps: TDD → build → commits (`feat: agregação pura de origens` / `feat: relatório de origens`) → memória.

### Tasks 28–29: Motivos de perda (§47)

**Lib `src/lib/reports/losses.ts`:**

```ts
export type LossesResult = {
  rows: {
    lossReasonId: string | null; label: string   // 'Sem motivo' quando null
    count: number
    lostValue: number
    byOwner: { ownerName: string; count: number }[]
    byStage: { stageName: string; count: number }[]   // etapa em que o negócio estava ao ser perdido — usa a penúltima linha de deal_stage_history OU a etapa lost; ver nota
  }[]
  monthly: { label: string; count: number; lostValue: number }[]
}
export function computeLosses(input: {
  lostDeals: { id: string; lossReasonId: string|null; value: number|null; ownerId: string|null; closedAt: string|null; priorStageName: string | null }[]
  reasonLabels: Record<string,string>
  ownerNames: Record<string,string>
  filters: ReportFilters
}): LossesResult
```
- `priorStageName`: a etapa `open` de onde o negócio foi para a etapa `lost` — o servidor calcula a partir da última linha de `deal_stage_history` com `stage_type != 'lost'` antes do fechamento (ou `null` se indisponível). Fallback aceitável: `null` → agrupa em "Etapa não registrada".
- `monthly`: bucket por mês de `closedAt`.

**Server + página:** SELECT deals `lost` com `closed_at` no período (`id, loss_reason_id, value, owner_id, closed_at`) + `loss_reasons` (label) + `deal_stage_history` desses deals para derivar `priorStageName` + `pipeline_stages` (nome). `losses-view.tsx`: tabela por motivo (qtd, valor perdido) + `<TimeSeries>` mensal + barras de distribuição por vendedor/etapa (pode ser `<GroupedBar>` ou barras simples).

- [ ] Steps: TDD → build → commits (`feat: agregação pura de motivos de perda` / `feat: relatório de motivos de perda`) → memória.

---

## Task 30: Automação — opção "equipe" na ação de atribuição

**Files:**
- Modify: `src/components/automations/node-config-dialog.tsx` (form da ação `reassign`: adicionar escolha "equipe" além de "membros")
- Modify: `src/server/automation-engine.ts:138-143` (resolver `teamId` → `memberIds` antes de chamar `automation_reassign`)
- Modify: `src/lib/automation-graph.ts` se o schema/validação do nó de ação tipar `params` de `reassign`
- Create/Modify: `tests/integration/automation-reassign-team.test.ts` ou caso no teste existente do engine

**Interfaces:**
- Consumes: `resolveTeamMemberIdsWithClient` (Task 2). RPC `automation_reassign` **inalterada** (já aceita `p_member_ids uuid[]`).
- Produces: params de `reassign` aceitam `{ mode: 'round_robin', teamId: string }` como alternativa a `{ mode: 'round_robin', memberIds: string[] }`.

- [ ] **Step 1: Ler `src/server/automation-engine.ts` em volta da linha 138 e `node-config-dialog.tsx` (ação reassign).**

- [ ] **Step 2: Teste de integração** — automação com nó `reassign` `{ mode: 'round_robin', teamId: '<id>' }`; processar via engine; confere que o `owner_id` do registro passou a ser um dos membros do time, alternando a cada execução (round-robin). Time vazio → job falha com mensagem clara (não atribui `null`).

- [ ] **Step 3: Rodar — falha.**

- [ ] **Step 4: Implementar**
  - Engine: no `case 'reassign'`, se `p.teamId` presente e `p.mode === 'round_robin'`, `const ids = await resolveTeamMemberIdsWithClient(supabase, p.teamId)` e passar `p_member_ids: ids` (se `ids.length === 0`, registrar erro do nó — reusar o caminho de erro por nó da Fase 6). Manter `memberIds` explícito funcionando.
  - Dialog: no form da ação `reassign` modo round-robin, um toggle "Por equipe" / "Escolher membros"; "Por equipe" mostra um select das equipes (carregar via prop — o editor já recebe dados da org; se não, adicionar `teams` às props do editor a partir da página `/automations/[id]`). Grava `params.teamId` em vez de `params.memberIds`.
  - `automation-graph.ts`: se houver tipo/validação de `reassign`, aceitar as duas formas.

- [ ] **Step 5: Rodar testes do engine + automações** → PASS. **Step 6:** `npm run build`. **Step 7:** Commit — `git commit -m "feat: automação de atribuição aceita equipe (expande para memberIds na execução)"`. **Step 8:** memória.

> Se a mudança no engine/editor se mostrar mais invasiva que o previsto (tocar em muitos arquivos da Fase 6), **pare e reporte** — esta é a task de menor prioridade da fase e pode virar débito para a Fase 8 sem prejuízo ao resto.

---

## Task 31: Seed — equipes, probabilidades, negócios históricos, metas

**Files:**
- Modify: `src/server/seed.ts`
- Modify: `tests/integration/` — se houver teste do seed (`grep -rl runSeed tests/`), estender; senão criar `tests/integration/seed-fase7.test.ts` que roda `runSeed` num Supabase de teste e confere as novas entidades.

**Interfaces:**
- Consumes: todo o schema das tasks 1–8.

- [ ] **Step 1: Ler `src/server/seed.ts` inteiro** (já lido no plano — 273 linhas; a função `runSeed` é idempotente por `slug`).

- [ ] **Step 2: Estender `runSeed`** (após a criação de pipeline/stages/deals, antes do `return`):
  - **Probabilidade nas etapas:** após inserir `stages`, um `update` por etapa com `probability` crescente: posições 0..5 → `[10, 25, 45, 60, 75, 90]`, "Fechado ganho" → 100, "Fechado perdido" → 0.
  - **Equipes:** `teams` "SDR" (membros: juliana) e "Closers" (membros: thiago, bianca — `bianca.rocha@steelfit.demo`). `team_members` inserts.
  - **Negócios históricos:** ampliar `dealsPlan` para ~12 negócios com `created_at` e `closed_at` (para os won/lost) espalhados nos últimos 90 dias (usar `new Date(Date.now() - N*86_400_000)`), `owner_id` variado entre juliana/thiago/bianca, `value` variado, `source` de um conjunto (`['Instagram', 'Indicação', 'Site', 'Google Ads', null]`), `expected_close_date` nos abertos, `probability` em alguns. Para gerar histórico de etapas real, criar cada negócio numa etapa inicial e depois chamar `admin.rpc('move_deal_to_stage', ...)` 1–3 vezes com timestamps — **ou**, mais simples e determinístico, inserir direto com `stage_id` final e deixar o backfill/trigger cobrir o mínimo (aceitável para demo; o funil histórico da demo ficará raso mas não vazio). **Decisão:** usar `move_deal_to_stage` para ~4 negócios (histórico rico) e insert direto para o resto.
  - **Motivos de perda:** adicionar mais 2 (`'Sem orçamento no momento'`, `'Escolheu concorrente'`) além do existente; distribuir entre os negócios perdidos.
  - **Metas:** 4 `goals`:
    - org, `revenue_won`, trimestre corrente, `target_value` ~ 1.3× da receita ganha semeada.
    - team "Closers", `deals_won`, mês corrente, alvo 5.
    - user juliana, `meetings_held`, mês corrente, alvo 8.
    - org, `activities_logged`, período já encerrado (mês passado), alvo baixo (já batido).
    - `created_by` = carla. Inserir via `admin` (bypassa o trigger de autorização, que exige `auth.uid()` — o seed roda com service role, `auth.uid()` é null; **o trigger `enforce_goal_authorship` vai barrar**). **Ação necessária:** o trigger precisa tolerar o contexto de service role — ajustar `enforce_goal_authorship` para `if auth.uid() is null then return coalesce(new, old); end if;` no topo (service role / seed / migrações), mantendo a checagem só quando há um usuário logado. Adicionar isso como um **Step no início desta task**: nova migration `<ts>_goal_authorship_allow_service_role.sql` com o `create or replace function` ajustado + regenerar tipos não é necessário (assinatura igual). Atualizar o teste da Task 8 se ele dependia do comportamento antigo com `auth.uid()` null (não depende — usa clientes logados).

- [ ] **Step 3: Ajustar `enforce_goal_authorship`** (migration nova conforme acima). Aplicar via `apply_migration`.

- [ ] **Step 4: Rodar o seed contra um projeto de teste** (`npm run seed` com `.env.local` apontando para um projeto descartável, ou conferir num teste de integração que cria e chama `runSeed`). Verificar: equipes criadas, etapas com probabilidade, ≥ 10 negócios, 4 metas, `deal_stage_history` populado.

- [ ] **Step 5: Rodar a suíte inteira** — `npm run test` (foreground). Corrigir qualquer regressão.

- [ ] **Step 6:** `npm run build`. **Step 7:** Commit — `git commit -m "feat: seed cobre equipes, probabilidade por etapa, negócios históricos e metas demo"`. **Step 8:** memória.

---

## Task 32: E2E smoke — `/reports` e `/goals`

**Files:**
- Create: `tests/e2e/reports-goals.spec.ts`

**Interfaces:**
- Consumes: o app inteiro rodando via `npm run dev` (Playwright sobe sozinho).

- [ ] **Step 1: Ler um spec e2e existente** (`tests/e2e/home.spec.ts`) para o padrão de login/seed.

- [ ] **Step 2: Escrever o spec**
  - login como um usuário `gestor` do seed (ou criar via helper do padrão existente).
  - `/reports` carrega, mostra os KPIs do dashboard (pelo menos um card com valor não vazio).
  - clicar na aba "Funil" → URL vira `/reports/funnel`, o filtro de período permanece na query.
  - mudar o período para "90 dias" → a página recarrega sem erro.
  - `/goals` mostra ≥ 1 card de meta com uma barra de progresso e um percentual.
  - login como `vendedor` → `/reports` não mostra o select de vendedor; `/goals` não mostra o botão "Nova meta".

- [ ] **Step 3: Rodar** — `npm run test:e2e -- reports-goals` (foreground). PASS.

- [ ] **Step 4:** Commit — `git commit -m "test: smoke e2e de /reports e /goals"`. **Step 5:** memória.

---

## Task 33: Fechamento da fase

- [ ] **Step 1: Verificação final** — `npm run test` (foreground, suíte inteira), `npm run build`, `npx tsc --noEmit`. Tudo verde. Colar a saída real na conversa (não afirmar sem evidência).
- [ ] **Step 2: Revisão final de branch inteira** — dispatch de um subagente (Opus) revisando todos os commits da fase de uma vez, procurando bugs de **integração entre tasks** (o padrão das Fases 5–6: os achados reais só aparecem na revisão da fase inteira, não nas revisões por task). Focar em: consistência dos tipos de `ReportFilters` entre `filters.ts` e cada `getXReportWithClient`; os SELECTs de relatório respeitam `ownerIds`/`pipelineId`/período em TODOS os relatórios (um esquecido = vazamento de escopo, não cross-tenant mas quebra a §39); `resolveReportFilters` nunca "abre" o filtro para vendedor; `deal_stage_history` consistente entre trigger e backfill; forecast lida com todos os `null`.
- [ ] **Step 3: Fix wave** se houver achados (dispatches paralelos sem overlap de arquivo) + re-review escopado.
- [ ] **Step 4: Atualizar memórias** — `project_easyfunnel_crm_roadmap` (Fase 7 CONCLUÍDA, Fase 8 próxima) e `project_fase7_relatorios_status` (resumo final: o que foi construído, achados da revisão, débito para a Fase 8). Atualizar `MEMORY.md`.
- [ ] **Step 5: Atualizar `CLAUDE.md`** do projeto — a linha de status das fases (Fase 7 concluída, Fase 8 próxima).
- [ ] **Step 6: Commit** — `git commit -m "docs: Fase 7 (Relatórios) concluída — status e roadmap"`.

---

## Self-Review (feito pelo autor do plano)

**Cobertura da spec:**
- §40 princípio (relatórios acionáveis) → todo o conjunto de tasks 16–29. ✓
- §41 dashboard comercial (KPIs + período + comparação) → Tasks 16–17 (10 KPIs, `deltas` vs. período anterior, `revenueSeries`). ✓
- §42 funil de conversão → Tasks 18–19 (`deal_stage_history`, count/pct/dropoff). ✓
- §43 pipeline analytics → Tasks 20–21 (valor/qtd/tempo por etapa/parados). ✓
- §44 forecast → Tasks 22–23 (total/ponderado/prováveis/fechados, por vendedor, por mês) + probabilidade efetiva (Task 9 `effectiveProbability`, Task 4 coluna). ✓
- §45 performance de vendedores → Tasks 24–25 (9 colunas, tabela ordenável, sem pódio). ✓
- §46 origens → Tasks 26–27 (leads/oport/ganhos/receita/conversão/ticket por origem, expansão por campanha). ✓
- §47 motivos de perda → Tasks 28–29 (qtd/valor/evolução/por vendedor/por etapa). ✓
- §48 metas → Tasks 8, 11, 12, 13 (5 métricas, escopo org/equipe/user, período livre, progresso + ritmo). ✓
- §86 probabilidade por etapa → Tasks 4–5. ✓
- §38 equipes (escopo reduzido) → Tasks 1–3 + uso em filtros (Task 10) + metas (Task 8/11) + automação (Task 30). ✓
- §39 visibilidade por papel → Task 10 (`resolveReportFilters` trava vendedor/sdr) + aplicado em cada relatório + Task 32 (e2e confirma UI). ✓
- Histórico de etapas → Tasks 6–7. ✓
- Navegação `/reports` abas + `/goals` separado → Tasks 13, 15. ✓
- Gráficos shadcn/Recharts → Task 14. ✓
- Seed → Task 31. Testes → distribuídos + Task 33. Débito Fase 8 → registrado na spec e reafirmado na Task 33. ✓

**Placeholder scan:** as tasks 16–29 usam o par lib/wiring com a Task 16/17 detalhada como modelo e cada relatório subsequente com sua assinatura completa, regras de agregação e SELECT descritos — sem "similar à Task N" sem conteúdo; o código pl/pgsql, os helpers puros e os testes-chave estão escritos por extenso. As tasks de UI (3, 5, 13, 15, componentes de 17–29) descrevem interface, props tipadas e apontam o componente-padrão existente a seguir (permitido em codebase estabelecido), com o teste concreto escrito. Aceitável para execução.

**Consistência de tipos:** `ReportFilters` definido uma vez em `src/lib/reports/shared.ts` (Task 9) e consumido por `resolveReportFilters` (Task 10) e por todo `computeX`/`getXReportWithClient`. `GoalMetric` idem. `GoalProgress` estendido na Task 14 com `series` — a Task 14 explicita a atualização do tipo e do teste da Task 11. `effectiveProbability(dealProbability, stageProbability)` — assinatura idêntica em Task 9 e no uso em dashboard/forecast. `resolveTeamMemberIdsWithClient` — mesma assinatura em Task 2, 10, 11, 30.

**Ajuste pescado no self-review:** o trigger `enforce_goal_authorship` (Task 8) barraria o seed (service role, `auth.uid()` null) — a Task 31 corrige com uma migration adicional (`auth.uid() is null` → permite). Registrado na Task 31, Step 3.
