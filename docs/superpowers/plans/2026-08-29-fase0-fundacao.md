# Fase 0 — Fundação Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir o alicerce técnico e visual do CRM EasyFunnel: projeto Next.js + Supabase, modelo de dados multi-tenant com isolamento por RLS, autenticação, onboarding de conta, design system real da marca EasyFunnel, shell de navegação e dados de demonstração.

**Architecture:** Next.js 15 (App Router, TypeScript) consumindo Supabase (Postgres, Auth) via `@supabase/ssr`. Toda regra de negócio sensível (criação de organização, convites) roda em funções Postgres `SECURITY DEFINER` chamadas via RPC, para que a autorização viva no banco, não só na aplicação. Server actions em `src/server/*` são finas: injetam um cliente Supabase em uma função pura testável e chamam a RPC correspondente.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS 3, shadcn/ui, Supabase (Postgres + Auth via `@supabase/ssr` e `@supabase/supabase-js`), Vitest + Testing Library, Playwright, Supabase CLI (dev local via Docker).

**Spec:** [docs/superpowers/specs/2026-08-29-fase0-fundacao-design.md](../specs/2026-08-29-fase0-fundacao-design.md)

## Global Constraints

- Stack fixa: Next.js (App Router, TypeScript) + Supabase (Postgres, Auth, Storage, Realtime). Deploy alvo: Vercel.
- Multi-tenant via Row Level Security: toda tabela de negócio carrega `organization_id` e é isolada por RLS no Postgres — nunca só na camada de aplicação.
- Isolamento entre organizações é não-negociável: precisa de teste automatizado direto contra o banco (dois usuários, duas organizações), não só inspeção via UI.
- Papéis (`membership_role`): `admin`, `gestor`, `vendedor`, `sdr`, `visualizador`.
- Autenticação: e-mail/senha + Google OAuth via Supabase Auth.
- Onboarding: signup self-service — usuário cria conta, organização é criada automaticamente, criador vira `admin`.
- Tokens de design (extraídos do site real do EasyFunnel, não inventados): accent teal `#0f766e` (hover `#0c5f58`, press `#0a4f49`, soft `#edf5f3`); neutros de `#ffffff` a `#0e1113`; sucesso `#157f4c`, erro `#b42318`, alerta `#b45309`; fontes Manrope (UI) e JetBrains Mono (dados/números); raios `4px/8px/9px/10px/999px`.
- Fora de escopo nesta fase: entidades de negócio (leads, contatos, negócios etc.), dark mode completo, permissões granulares por campo, qualquer integração com o orquestrador EasyFunnel/GHL.
- Pré-requisitos de máquina: Docker Desktop rodando e Supabase CLI instalado (desenvolvimento local antes de qualquer alteração remota, conforme guidance oficial do Supabase).

---

### Task 1: Scaffold do projeto Next.js

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `.eslintrc.json`, `.gitignore`
- Create: `src/app/layout.tsx`, `src/app/page.tsx` (placeholder temporário, substituído na Task 18)

**Interfaces:**
- Produces: projeto Next.js 15 App Router rodando em `npm run dev`, `src/` como diretório raiz de código.

- [ ] **Step 1: Criar o projeto**

```bash
npx create-next-app@latest . --typescript --eslint --tailwind --app --src-dir --import-alias "@/*" --no-turbopack
```

Responda "Yes" para usar o diretório atual (vazio) quando perguntado.

- [ ] **Step 2: Verificar que o projeto builda e roda**

Run: `npm run build`
Expected: build concluído sem erros.

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "chore: scaffold do projeto Next.js"
```

---

### Task 2: Design system — tokens, fontes e shadcn/ui

**Files:**
- Modify: `tailwind.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`
- Create: `components.json` (gerado pelo shadcn), `src/lib/utils.ts` (gerado pelo shadcn), `src/components/ui/*` (button, input, dialog, dropdown-menu, popover, command, avatar, select — gerados pelo shadcn)
- Test: `tests/unit/design-tokens.test.ts`

**Interfaces:**
- Produces: `cn()` em `@/lib/utils` (usado por todos os componentes de UI a partir daqui); classes Tailwind `accent`, `accent-hover`, `accent-press`, `accent-soft`, `teal-{50,100,200,500,600,700,800}`, `gray-{0,25,50,100,200,300,400,500,600,700,800,900,950}`, `success-*`, `danger-*`, `warning-*`; `fontFamily.sans` = Manrope, `fontFamily.mono` = JetBrains Mono; `borderRadius.{sm,md,lg,xl,pill}`.

- [ ] **Step 1: Escrever o teste dos tokens (falha primeiro)**

```ts
// tests/unit/design-tokens.test.ts
import { describe, it, expect } from 'vitest'
import tailwindConfig from '../../tailwind.config'

describe('design tokens', () => {
  it('expõe as escalas de cor accent, gray e semânticas', () => {
    const colors = tailwindConfig.theme?.extend?.colors as Record<string, unknown>
    expect(colors).toHaveProperty('accent')
    expect(colors).toHaveProperty('gray')
    expect(colors).toHaveProperty('success')
    expect(colors).toHaveProperty('danger')
    expect(colors).toHaveProperty('warning')
  })

  it('expõe Manrope e JetBrains Mono como fontes', () => {
    const fontFamily = tailwindConfig.theme?.extend?.fontFamily as Record<string, string[]>
    expect(fontFamily.sans[0]).toBe('Manrope')
    expect(fontFamily.mono[0]).toBe('JetBrains Mono')
  })
})
```

(Este teste vai falhar até a Task 3 configurar o Vitest — segue para o Step 2 mesmo assim, ele será executado de fato ao fim da Task 3.)

- [ ] **Step 2: Configurar `tailwind.config.ts`**

```ts
import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        accent: {
          DEFAULT: '#0f766e',
          hover: '#0c5f58',
          press: '#0a4f49',
          soft: '#edf5f3',
        },
        teal: {
          50: '#edf5f3',
          100: '#d6e8e4',
          200: '#a9cfc9',
          500: '#12867c',
          600: '#0f766e',
          700: '#0c5f58',
          800: '#0a4f49',
        },
        gray: {
          0: '#ffffff',
          25: '#fafbfa',
          50: '#f6f7f6',
          100: '#edefee',
          200: '#dce1e0',
          300: '#c3cac8',
          400: '#98a1a0',
          500: '#6e7877',
          600: '#5b6568',
          700: '#3c4446',
          800: '#242a2c',
          900: '#14181a',
          950: '#0e1113',
        },
        success: { 50: '#e9f5ee', 600: '#157f4c', 700: '#11623b' },
        danger: { 50: '#fdecea', 600: '#b42318', 700: '#8f1c13' },
        warning: { 50: '#fdf3e3', 600: '#b45309', 700: '#8f4107' },
      },
      fontFamily: {
        sans: ['Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '9px',
        xl: '10px',
        pill: '999px',
      },
    },
  },
  plugins: [],
}

export default config
```

- [ ] **Step 3: Configurar `src/app/globals.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --color-accent: #0f766e;
  --color-accent-hover: #0c5f58;
  --color-accent-press: #0a4f49;
  --color-accent-soft: #edf5f3;

  --color-gray-0: #ffffff;
  --color-gray-25: #fafbfa;
  --color-gray-50: #f6f7f6;
  --color-gray-100: #edefee;
  --color-gray-200: #dce1e0;
  --color-gray-300: #c3cac8;
  --color-gray-400: #98a1a0;
  --color-gray-500: #6e7877;
  --color-gray-600: #5b6568;
  --color-gray-700: #3c4446;
  --color-gray-800: #242a2c;
  --color-gray-900: #14181a;
  --color-gray-950: #0e1113;

  --color-success-50: #e9f5ee;
  --color-success-600: #157f4c;
  --color-success-700: #11623b;

  --color-danger-50: #fdecea;
  --color-danger-600: #b42318;
  --color-danger-700: #8f1c13;

  --color-warning-50: #fdf3e3;
  --color-warning-600: #b45309;
  --color-warning-700: #8f4107;

  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 9px;
  --radius-xl: 10px;
  --radius-pill: 999px;
}

body {
  background-color: var(--color-gray-25);
  color: var(--color-gray-900);
}
```

- [ ] **Step 4: Carregar as fontes via `next/font` em `src/app/layout.tsx`**

```tsx
import { Manrope, JetBrains_Mono } from 'next/font/google'
import './globals.css'

const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope' })
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains-mono' })

export const metadata = { title: 'EasyFunnel CRM' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${manrope.variable} ${jetbrainsMono.variable} font-sans`}>
      <body>{children}</body>
    </html>
  )
}
```

- [ ] **Step 5: Inicializar shadcn/ui e adicionar os componentes primitivos usados nas próximas fases**

```bash
npx shadcn@latest init -d
npx shadcn@latest add button input dialog dropdown-menu popover command avatar select
```

Isso cria `components.json`, `src/lib/utils.ts` (com a função `cn()`) e `src/components/ui/*.tsx`.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat: design system com tokens da marca EasyFunnel e componentes shadcn/ui"
```

---

### Task 3: Configurar Vitest + Testing Library

**Files:**
- Create: `vitest.config.ts`, `vitest.setup.ts`
- Modify: `package.json` (scripts `test`, `test:watch`)

**Interfaces:**
- Produces: `npm run test` executa todos os testes em `tests/**/*.test.{ts,tsx}` com ambiente `jsdom`, alias `@/*` resolvido, matchers do `@testing-library/jest-dom` disponíveis globalmente, e `process.env` populado a partir de `.env.local` (necessário para os testes de integração das Tasks 5, 6, 7, 11, 12, 13 e 19, que leem `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` diretamente de `process.env`).

- [ ] **Step 1: Instalar dependências**

```bash
npm install -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event vite-tsconfig-paths dotenv
```

- [ ] **Step 2: Criar `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import { config as loadEnv } from 'dotenv'

loadEnv({ path: '.env.local' })

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
  },
})
```

`.env.local` ainda não existe nesta task (ele é criado na Task 4) — `loadEnv` simplesmente não encontra o arquivo e segue em frente sem erro; a partir da Task 4, os testes de integração passam a enxergar as variáveis.

- [ ] **Step 3: Criar `vitest.setup.ts`**

```ts
import '@testing-library/jest-dom/vitest'
```

- [ ] **Step 4: Adicionar scripts em `package.json`**

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

- [ ] **Step 5: Rodar a suíte (deve incluir o teste de tokens da Task 2, agora passando)**

Run: `npm run test`
Expected: `tests/unit/design-tokens.test.ts` passa (2 testes).

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: configura Vitest e Testing Library"
```

---

### Task 4: Projeto Supabase local

**Files:**
- Create: `supabase/config.toml` (gerado pelo CLI), `.env.local`, `.env.local.example`

**Interfaces:**
- Produces: instância local do Supabase rodando (`http://127.0.0.1:54321`), variáveis `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` disponíveis em `.env.local`.

- [ ] **Step 1: Instalar o Supabase CLI e inicializar**

```bash
npx supabase init
npx supabase start
```

Guarde a saída — ela imprime `API URL`, `anon key` e `service_role key` locais.

- [ ] **Step 2: Criar `.env.local`**

```bash
# .env.local — preencher com os valores impressos por `supabase start`
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key impressa pelo CLI>
SUPABASE_SERVICE_ROLE_KEY=<service_role key impressa pelo CLI>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

- [ ] **Step 3: Criar `.env.local.example`** com as mesmas chaves e valores vazios, e confirmar que `.env.local` está no `.gitignore` (o scaffold do Next.js já inclui a regra `.env*`).

**Atenção:** essa mesma regra `.env*` do `.gitignore` gerado pelo Next.js também ignora `.env.local.example`, impedindo que ele seja commitado. Adicione a exceção logo abaixo da linha `.env*` em `.gitignore`:

```gitignore
.env*
!.env.local.example
```

- [ ] **Step 4: Verificar que a instância está de pé**

Run: `npx supabase status`
Expected: lista de serviços com status `RUNNING`.

- [ ] **Step 5: Commit**

```bash
git add supabase/config.toml .env.local.example .gitignore
git commit -m "chore: inicializa projeto Supabase local"
```

**Nota manual (fora do plano automatizável):** para o login Google funcionar de ponta a ponta em produção, será necessário criar credenciais OAuth no Google Cloud Console e configurá-las no painel do Supabase (Authentication → Providers → Google) — isso não pode ser feito via código/CLI e fica pendente para quando o projeto remoto for provisionado.

---

### Task 5: Migration 0001 — schema core (organizations, profiles, memberships, invitations)

**Files:**
- Create: `supabase/migrations/0001_core_schema.sql`
- Test: `tests/integration/core-schema.test.ts`

**Interfaces:**
- Produces: tabelas `organizations`, `profiles`, `memberships`, `invitations`; tipo enum `membership_role`; trigger que cria `profiles` automaticamente a partir de `auth.users`.

- [ ] **Step 1: Criar a migration**

```bash
npx supabase migration new core_schema
```

Substitua o conteúdo do arquivo gerado (`supabase/migrations/<timestamp>_core_schema.sql`) por:

```sql
create extension if not exists "pgcrypto";

create type membership_role as enum ('admin', 'gestor', 'vendedor', 'sdr', 'visualizador');

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role membership_role not null,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  email text not null,
  role membership_role not null,
  token uuid not null default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending','accepted','expired')),
  invited_by uuid not null references profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```

- [ ] **Step 2: Aplicar a migration localmente**

Run: `npx supabase db reset`
Expected: migrations aplicadas sem erro.

- [ ] **Step 3: Escrever o teste de integração (falha primeiro, antes de rodar o reset acima não faz sentido — rode o teste agora para confirmar que passa)**

```ts
// tests/integration/core-schema.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('core schema', () => {
  it('cria um profile automaticamente quando um auth.users é inserido', async () => {
    const email = `trigger-${Date.now()}@teste.local`
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: 'senha-teste-123',
      email_confirm: true,
      user_metadata: { full_name: 'Usuário Trigger' },
    })
    expect(error).toBeNull()

    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', data!.user!.id)
      .single()

    expect(profile?.email).toBe(email)
    expect(profile?.full_name).toBe('Usuário Trigger')
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/core-schema.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations tests/integration/core-schema.test.ts
git commit -m "feat: schema core multi-tenant (organizations, profiles, memberships, invitations)"
```

---

### Task 6: Migration 0002 — RLS e funções RPC (isolamento não-negociável)

**Files:**
- Create: `supabase/migrations/0002_rls_and_rpc.sql`
- Test: `tests/integration/rls-isolation.test.ts`

**Interfaces:**
- Consumes: tabelas da Task 5.
- Produces: função `public.user_organization_ids()`; RPCs `create_organization(org_name text, org_slug text)`, `create_invitation(p_organization_id uuid, p_email text, p_role membership_role)`, `accept_invitation(p_token uuid)`; políticas de RLS em `organizations`, `profiles`, `memberships`, `invitations`.

- [ ] **Step 1: Criar a migration**

```bash
npx supabase migration new rls_and_rpc
```

Conteúdo:

```sql
create function public.user_organization_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.memberships where user_id = auth.uid();
$$;

alter table organizations enable row level security;
alter table profiles enable row level security;
alter table memberships enable row level security;
alter table invitations enable row level security;

create policy "orgs_select_members" on organizations
  for select using (id in (select public.user_organization_ids()));

create policy "orgs_update_admin" on organizations
  for update using (
    id in (select organization_id from memberships where user_id = auth.uid() and role = 'admin')
  );

create policy "profiles_select_self" on profiles
  for select using (id = auth.uid());

create policy "profiles_select_teammates" on profiles
  for select using (
    id in (select user_id from memberships where organization_id in (select public.user_organization_ids()))
  );

create policy "profiles_update_self" on profiles
  for update using (id = auth.uid());

create policy "memberships_select_own_org" on memberships
  for select using (organization_id in (select public.user_organization_ids()));

create policy "invitations_select_own_org" on invitations
  for select using (organization_id in (select public.user_organization_ids()));

create function public.create_organization(org_name text, org_slug text)
returns organizations
language plpgsql
security definer
set search_path = public
as $$
declare
  new_org organizations;
begin
  insert into organizations (name, slug) values (org_name, org_slug)
  returning * into new_org;

  insert into memberships (organization_id, user_id, role)
  values (new_org.id, auth.uid(), 'admin');

  return new_org;
end;
$$;

revoke all on function public.create_organization(text, text) from public;
grant execute on function public.create_organization(text, text) to authenticated;

create function public.create_invitation(p_organization_id uuid, p_email text, p_role membership_role)
returns invitations
language plpgsql
security definer
set search_path = public
as $$
declare
  new_invitation invitations;
  is_admin boolean;
begin
  select exists(
    select 1 from memberships
    where organization_id = p_organization_id and user_id = auth.uid() and role = 'admin'
  ) into is_admin;

  if not is_admin then
    raise exception 'Apenas administradores podem convidar membros';
  end if;

  insert into invitations (organization_id, email, role, invited_by)
  values (p_organization_id, p_email, p_role, auth.uid())
  returning * into new_invitation;

  return new_invitation;
end;
$$;

revoke all on function public.create_invitation(uuid, text, membership_role) from public;
grant execute on function public.create_invitation(uuid, text, membership_role) to authenticated;

create function public.accept_invitation(p_token uuid)
returns memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  inv invitations;
  new_membership memberships;
begin
  select * into inv from invitations
    where token = p_token and status = 'pending' and expires_at > now();

  if not found then
    raise exception 'Convite inválido ou expirado';
  end if;

  if inv.email <> (select email from profiles where id = auth.uid()) then
    raise exception 'Este convite foi enviado para outro e-mail';
  end if;

  insert into memberships (organization_id, user_id, role)
  values (inv.organization_id, auth.uid(), inv.role)
  on conflict (organization_id, user_id) do update set role = excluded.role
  returning * into new_membership;

  update invitations set status = 'accepted' where id = inv.id;

  return new_membership;
end;
$$;

revoke all on function public.accept_invitation(uuid) from public;
grant execute on function public.accept_invitation(uuid) to authenticated;
```

- [ ] **Step 2: Aplicar localmente**

Run: `npx supabase db reset`
Expected: sem erros.

- [ ] **Step 3: Escrever o teste de isolamento entre organizações (o teste crítico do produto)**

```ts
// tests/integration/rls-isolation.test.ts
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
  const client = createClient(url, anonKey)
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('isolamento de RLS entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`org-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`org-b-${suffix}@teste.local`, 'senha-teste-123')

    clientA = await signIn(`org-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`org-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Organização A',
      org_slug: `org-a-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientB.rpc('create_organization', {
      org_name: 'Organização B',
      org_slug: `org-b-${suffix}`,
    })
  })

  it('usuário B não vê a organização A em um select', async () => {
    const { data } = await clientB.from('organizations').select('*').eq('id', orgAId)
    expect(data).toEqual([])
  })

  it('usuário B não vê memberships da organização A', async () => {
    const { data } = await clientB.from('memberships').select('*').eq('organization_id', orgAId)
    expect(data).toEqual([])
  })

  it('usuário A consegue ver e gerenciar a organização A', async () => {
    const { data } = await clientA.from('organizations').select('*').eq('id', orgAId)
    expect(data).toHaveLength(1)
  })

  it('create_invitation falha para quem não é admin da organização alvo', async () => {
    const { error } = await clientB.rpc('create_invitation', {
      p_organization_id: orgAId,
      p_email: 'intruso@teste.local',
      p_role: 'vendedor',
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/rls-isolation.test.ts`
Expected: PASS (4 testes)

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations tests/integration/rls-isolation.test.ts
git commit -m "feat: RLS e RPCs de organização/convite com teste de isolamento entre tenants"
```

---

### Task 7: Migration 0003 — pipelines e pipeline_stages (mínimo)

**Files:**
- Create: `supabase/migrations/0003_pipelines_minimal.sql`
- Test: `tests/integration/pipelines.test.ts`

**Interfaces:**
- Consumes: `public.user_organization_ids()` (Task 6).
- Produces: tabelas `pipelines` (`id`, `organization_id`, `name`, `created_at`), `pipeline_stages` (`id`, `pipeline_id`, `name`, `position`, `created_at`).

- [ ] **Step 1: Criar a migration**

```bash
npx supabase migration new pipelines_minimal
```

```sql
create table pipelines (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  pipeline_id uuid not null references pipelines(id) on delete cascade,
  name text not null,
  position integer not null,
  created_at timestamptz not null default now()
);

alter table pipelines enable row level security;
alter table pipeline_stages enable row level security;

create policy "pipelines_select_org" on pipelines
  for select using (organization_id in (select public.user_organization_ids()));

create policy "pipelines_insert_org" on pipelines
  for insert with check (organization_id in (select public.user_organization_ids()));

create policy "pipeline_stages_select_org" on pipeline_stages
  for select using (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );

create policy "pipeline_stages_insert_org" on pipeline_stages
  for insert with check (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );
```

- [ ] **Step 2: Aplicar localmente**

Run: `npx supabase db reset`
Expected: sem erros.

- [ ] **Step 3: Escrever o teste de isolamento para pipelines**

```ts
// tests/integration/pipelines.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('isolamento de RLS em pipelines', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await admin.auth.admin.createUser({ email: `pipe-a-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true })
    await admin.auth.admin.createUser({ email: `pipe-b-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true })

    clientA = createClient(url, anonKey)
    await clientA.auth.signInWithPassword({ email: `pipe-a-${suffix}@teste.local`, password: 'senha-teste-123' })
    clientB = createClient(url, anonKey)
    await clientB.auth.signInWithPassword({ email: `pipe-b-${suffix}@teste.local`, password: 'senha-teste-123' })

    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'Org Pipe A', org_slug: `org-pipe-a-${suffix}` })
    orgAId = (orgA as { id: string }).id
  })

  it('usuário B não consegue inserir um pipeline na organização A', async () => {
    const { error } = await clientB.from('pipelines').insert({ organization_id: orgAId, name: 'Pipeline invasor' })
    expect(error).not.toBeNull()
  })

  it('usuário A consegue criar um pipeline com etapas na própria organização', async () => {
    const { data: pipeline, error } = await clientA
      .from('pipelines')
      .insert({ organization_id: orgAId, name: 'Vendas' })
      .select()
      .single()
    expect(error).toBeNull()

    const { error: stagesError } = await clientA.from('pipeline_stages').insert([
      { pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 },
      { pipeline_id: pipeline!.id, name: 'Fechado ganho', position: 1 },
    ])
    expect(stagesError).toBeNull()
  })

  it('usuário B não vê os pipelines da organização A', async () => {
    const { data } = await clientB.from('pipelines').select('*').eq('organization_id', orgAId)
    expect(data).toEqual([])
  })
})
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/pipelines.test.ts`
Expected: PASS (3 testes)

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations tests/integration/pipelines.test.ts
git commit -m "feat: schema minimo de pipelines e etapas com RLS"
```

---

### Task 8: Tipos gerados, clientes Supabase e middleware de sessão

**Files:**
- Create: `src/types/database.types.ts` (gerado), `src/lib/supabase/client.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, `middleware.ts`
- Test: `tests/unit/middleware.test.ts`

**Interfaces:**
- Produces: `Database` (tipo, de `@/types/database.types`); `createClient()` em `@/lib/supabase/client` (cliente de navegador); `createClient()` (async) em `@/lib/supabase/server` (cliente de Server Component/Action); `createAdminClient()` em `@/lib/supabase/admin` (service role, uso server-only); `isPublicPath(pathname: string): boolean` exportado de `middleware.ts`.

- [ ] **Step 1: Instalar dependências**

```bash
npm install @supabase/ssr @supabase/supabase-js
```

- [ ] **Step 2: Gerar os tipos do banco local**

```bash
npx supabase gen types typescript --local > src/types/database.types.ts
```

- [ ] **Step 3: Criar `src/lib/supabase/client.ts`**

```ts
import { createBrowserClient } from '@supabase/ssr'
import type { Database } from '@/types/database.types'

export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
```

- [ ] **Step 4: Criar `src/lib/supabase/server.ts`**

```ts
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from '@/types/database.types'

export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          } catch {
            // chamado a partir de um Server Component; o middleware cuida do refresh da sessão
          }
        },
      },
    }
  )
}
```

- [ ] **Step 5: Criar `src/lib/supabase/admin.ts`**

```ts
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export function createAdminClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}
```

- [ ] **Step 6: Escrever o teste do middleware (falha primeiro)**

```ts
// tests/unit/middleware.test.ts
import { describe, it, expect } from 'vitest'
import { isPublicPath } from '../../middleware'

describe('isPublicPath', () => {
  it('trata /login, /signup e /invite/* como públicas', () => {
    expect(isPublicPath('/login')).toBe(true)
    expect(isPublicPath('/signup')).toBe(true)
    expect(isPublicPath('/invite/abc-123')).toBe(true)
  })

  it('trata rotas do app como protegidas', () => {
    expect(isPublicPath('/')).toBe(false)
    expect(isPublicPath('/leads')).toBe(false)
  })
})
```

- [ ] **Step 7: Criar `middleware.ts` na raiz do projeto**

```ts
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

const PUBLIC_PATHS = ['/login', '/signup', '/invite']

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((path) => pathname.startsWith(path))
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  const pathIsPublic = isPublicPath(request.nextUrl.pathname)

  if (!user && !pathIsPublic) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (user && (request.nextUrl.pathname === '/login' || request.nextUrl.pathname === '/signup')) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
```

- [ ] **Step 8: Rodar o teste**

Run: `npm run test -- tests/unit/middleware.test.ts`
Expected: PASS (2 testes)

- [ ] **Step 9: Commit**

```bash
git add src/types src/lib/supabase middleware.ts tests/unit/middleware.test.ts
git commit -m "feat: clientes Supabase tipados e middleware de sessao/rotas publicas"
```

---

### Task 9: Página e formulário de signup

**Files:**
- Create: `src/app/(auth)/layout.tsx`, `src/app/(auth)/signup/page.tsx`, `src/components/auth/signup-form.tsx`
- Test: `tests/unit/signup-form.test.tsx`

**Interfaces:**
- Consumes: `createClient()` de `@/lib/supabase/client` (Task 8).
- Produces: componente `SignupForm` (usa `supabase.auth.signUp` e `supabase.auth.signInWithOAuth`), rota `/signup`.

- [ ] **Step 1: Escrever o teste (falha primeiro — o componente ainda não existe)**

```tsx
// tests/unit/signup-form.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SignupForm } from '@/components/auth/signup-form'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const signUp = vi.fn()
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signUp, signInWithOAuth: vi.fn() } }),
}))

describe('SignupForm', () => {
  it('rejeita senhas com menos de 8 caracteres', async () => {
    render(<SignupForm />)
    await userEvent.type(screen.getByLabelText('Nome completo'), 'Ana Souza')
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), '123')
    await userEvent.click(screen.getByRole('button', { name: /criar conta/i }))

    expect(screen.getByText(/pelo menos 8 caracteres/i)).toBeInTheDocument()
    expect(signUp).not.toHaveBeenCalled()
  })

  it('cria a conta e redireciona para o onboarding', async () => {
    signUp.mockResolvedValue({ error: null })
    render(<SignupForm />)
    await userEvent.type(screen.getByLabelText('Nome completo'), 'Ana Souza')
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-forte-123')
    await userEvent.click(screen.getByRole('button', { name: /criar conta/i }))

    expect(signUp).toHaveBeenCalledWith({
      email: 'ana@empresa.com',
      password: 'senha-forte-123',
      options: { data: { full_name: 'Ana Souza' } },
    })
    expect(push).toHaveBeenCalledWith('/onboarding')
  })
})
```

- [ ] **Step 2: Rodar o teste e confirmar que falha**

Run: `npm run test -- tests/unit/signup-form.test.tsx`
Expected: FAIL (módulo `@/components/auth/signup-form` não encontrado)

- [ ] **Step 3: Criar `src/components/auth/signup-form.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function SignupForm() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.')
      return
    }

    setIsSubmitting(true)
    const supabase = createClient()
    const { error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })
    setIsSubmitting(false)

    if (signUpError) {
      setError('Não foi possível criar sua conta. Verifique os dados e tente novamente.')
      return
    }

    router.push('/onboarding')
  }

  async function handleGoogleSignIn() {
    const supabase = createClient()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/onboarding` },
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      <button
        type="button"
        onClick={handleGoogleSignIn}
        className="rounded-md border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        Continuar com Google
      </button>

      <div className="text-center text-xs text-gray-400">ou</div>

      <label htmlFor="full-name" className="text-xs text-gray-500">Nome completo</label>
      <input id="full-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      <label htmlFor="email" className="text-xs text-gray-500">E-mail</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      <label htmlFor="password" className="text-xs text-gray-500">Senha</label>
      <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      {error && <p className="text-xs text-danger-600">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isSubmitting ? 'Criando conta...' : 'Criar conta'}
      </button>
    </form>
  )
}
```

- [ ] **Step 4: Rodar o teste novamente**

Run: `npm run test -- tests/unit/signup-form.test.tsx`
Expected: PASS (2 testes)

- [ ] **Step 5: Criar o layout e a página**

```tsx
// src/app/(auth)/layout.tsx
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-25 p-6">
      {children}
    </div>
  )
}
```

```tsx
// src/app/(auth)/signup/page.tsx
import { SignupForm } from '@/components/auth/signup-form'

export default function SignupPage() {
  return (
    <div className="flex flex-col items-center gap-6">
      <h1 className="text-lg font-semibold text-gray-900">Crie sua conta no EasyFunnel CRM</h1>
      <SignupForm />
    </div>
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add src/app/\(auth\) src/components/auth/signup-form.tsx tests/unit/signup-form.test.tsx
git commit -m "feat: pagina e formulario de signup"
```

---

### Task 10: Página e formulário de login

**Files:**
- Create: `src/app/(auth)/login/page.tsx`, `src/components/auth/login-form.tsx`
- Test: `tests/unit/login-form.test.tsx`

**Interfaces:**
- Consumes: `createClient()` de `@/lib/supabase/client` (Task 8).
- Produces: componente `LoginForm`, rota `/login` (honra `?redirect=`).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/login-form.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginForm } from '@/components/auth/login-form'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams('redirect=/tasks'),
}))

const signInWithPassword = vi.fn()
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signInWithPassword, signInWithOAuth: vi.fn() } }),
}))

describe('LoginForm', () => {
  it('mostra erro para credenciais invalidas', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'invalid' } })
    render(<LoginForm />)
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-errada')
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }))

    expect(await screen.findByText(/e-mail ou senha incorretos/i)).toBeInTheDocument()
  })

  it('redireciona para o parametro redirect apos login', async () => {
    signInWithPassword.mockResolvedValue({ error: null })
    render(<LoginForm />)
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@empresa.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-certa-123')
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }))

    expect(push).toHaveBeenCalledWith('/tasks')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/login-form.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/auth/login-form.tsx`**

```tsx
'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    const supabase = createClient()
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
    setIsSubmitting(false)

    if (signInError) {
      setError('E-mail ou senha incorretos.')
      return
    }

    router.push(searchParams.get('redirect') ?? '/')
  }

  async function handleGoogleSignIn() {
    const supabase = createClient()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${searchParams.get('redirect') ?? '/'}` },
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex w-full max-w-sm flex-col gap-3">
      <button type="button" onClick={handleGoogleSignIn} className="rounded-md border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
        Continuar com Google
      </button>

      <div className="text-center text-xs text-gray-400">ou</div>

      <label htmlFor="email" className="text-xs text-gray-500">E-mail</label>
      <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      <label htmlFor="password" className="text-xs text-gray-500">Senha</label>
      <input id="password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />

      {error && <p className="text-xs text-danger-600">{error}</p>}

      <button type="submit" disabled={isSubmitting} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isSubmitting ? 'Entrando...' : 'Entrar'}
      </button>
    </form>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/login-form.test.tsx`
Expected: PASS (2 testes)

- [ ] **Step 5: Criar a página**

```tsx
// src/app/(auth)/login/page.tsx
import { LoginForm } from '@/components/auth/login-form'

export default function LoginPage() {
  return (
    <div className="flex flex-col items-center gap-6">
      <h1 className="text-lg font-semibold text-gray-900">Entrar no EasyFunnel CRM</h1>
      <LoginForm />
    </div>
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add src/app/\(auth\)/login src/components/auth/login-form.tsx tests/unit/login-form.test.tsx
git commit -m "feat: pagina e formulario de login"
```

---

### Task 11: Server action de organização

**Files:**
- Create: `src/server/organizations.ts`
- Test: `tests/integration/organizations.test.ts`

**Interfaces:**
- Consumes: RPC `create_organization` (Task 6), `createClient()` de `@/lib/supabase/server` (Task 8).
- Produces: `slugify(name: string): string`; `createOrganizationWithClient(supabase, name: string): Promise<{ id: string; name: string; slug: string }>`; `createOrganization(name: string): Promise<{ id: string; name: string; slug: string }>` (server action, usada pela Task 14).

- [ ] **Step 1: Escrever o teste de integração (falha primeiro)**

```ts
// tests/integration/organizations.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createOrganizationWithClient, slugify } from '@/server/organizations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('slugify', () => {
  it('remove acentos e espacos', () => {
    expect(slugify('Steel Fit Academias')).toBe('steel-fit-academias')
  })
})

describe('createOrganizationWithClient', () => {
  it('cria a organizacao e o usuario vira admin', async () => {
    const email = `org-owner-${Date.now()}@teste.local`
    await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
    const client = createClient(url, anonKey)
    await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })

    const organization = await createOrganizationWithClient(client, 'Minha Empresa')
    expect(organization.name).toBe('Minha Empresa')

    const { data: memberships } = await admin
      .from('memberships')
      .select('role')
      .eq('organization_id', organization.id)

    expect(memberships).toHaveLength(1)
    expect(memberships![0].role).toBe('admin')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/organizations.test.ts`
Expected: FAIL (módulo `@/server/organizations` não encontrado)

- [ ] **Step 3: Criar `src/server/organizations.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database.types'

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

export async function createOrganizationWithClient(
  supabase: SupabaseClient<Database>,
  name: string
) {
  const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 7)}`

  const { data, error } = await supabase.rpc('create_organization', {
    org_name: name,
    org_slug: slug,
  })

  if (error) throw new Error('Não foi possível criar a organização.')
  return data!
}

export async function createOrganization(name: string) {
  'use server'
  const supabase = await createClient()
  return createOrganizationWithClient(supabase, name)
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/organizations.test.ts`
Expected: PASS (2 testes)

- [ ] **Step 5: Commit**

```bash
git add src/server/organizations.ts tests/integration/organizations.test.ts
git commit -m "feat: server action de criacao de organizacao"
```

---

### Task 12: Server action de pipeline padrão

**Files:**
- Create: `src/server/pipelines.ts`
- Test: `tests/integration/pipeline-bootstrap.test.ts`

**Interfaces:**
- Consumes: tabelas `pipelines`/`pipeline_stages` (Task 7), `createOrganizationWithClient` (Task 11).
- Produces: `createDefaultPipelineWithClient(supabase, organizationId: string, name: string): Promise<{ id: string; name: string }>`; `createDefaultPipeline(organizationId: string, name: string)` (server action, usada pela Task 14).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```ts
// tests/integration/pipeline-bootstrap.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createOrganizationWithClient } from '@/server/organizations'
import { createDefaultPipelineWithClient } from '@/server/pipelines'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('createDefaultPipelineWithClient', () => {
  it('cria o pipeline com as 8 etapas padrao de vendas', async () => {
    const email = `pipeline-owner-${Date.now()}@teste.local`
    await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
    const client = createClient(url, anonKey)
    await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
    const organization = await createOrganizationWithClient(client, 'Empresa Pipeline')

    const pipeline = await createDefaultPipelineWithClient(client, organization.id, 'Vendas')

    const { data: stages } = await admin
      .from('pipeline_stages')
      .select('name, position')
      .eq('pipeline_id', pipeline.id)
      .order('position')

    expect(stages).toHaveLength(8)
    expect(stages![0].name).toBe('Novo Lead')
    expect(stages![6].name).toBe('Fechado ganho')
    expect(stages![7].name).toBe('Fechado perdido')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/pipeline-bootstrap.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/pipelines.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database.types'

const DEFAULT_STAGES = [
  'Novo Lead',
  'Contato realizado',
  'Qualificado',
  'Reunião agendada',
  'Proposta enviada',
  'Negociação',
  'Fechado ganho',
  'Fechado perdido',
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

  const stagesPayload = DEFAULT_STAGES.map((stageName, index) => ({
    pipeline_id: pipeline.id,
    name: stageName,
    position: index,
  }))

  const { error: stagesError } = await supabase.from('pipeline_stages').insert(stagesPayload)
  if (stagesError) throw new Error('Não foi possível criar as etapas do pipeline.')

  return pipeline
}

export async function createDefaultPipeline(organizationId: string, name: string) {
  'use server'
  const supabase = await createClient()
  return createDefaultPipelineWithClient(supabase, organizationId, name)
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/integration/pipeline-bootstrap.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/server/pipelines.ts tests/integration/pipeline-bootstrap.test.ts
git commit -m "feat: server action de pipeline padrao com etapas de vendas"
```

---

### Task 13: Server actions de convite + página de aceite

**Files:**
- Create: `src/server/invitations.ts`, `src/app/invite/[token]/page.tsx`
- Test: `tests/integration/invitations.test.ts`, `tests/unit/accept-invitation-page.test.tsx`

**Interfaces:**
- Consumes: RPCs `create_invitation`/`accept_invitation` (Task 6), `createAdminClient()` (Task 8).
- Produces: `type MembershipRole = Database['public']['Enums']['membership_role']`; `inviteMemberWithClient(supabase, organizationId, email, role)`; `inviteMember(organizationId, email, role)` (server action, usada pelas Tasks 14 e 17); `acceptInvitationWithClient(supabase, token)`; `acceptInvitation(token)` (server action, usada pela página de aceite).

- [ ] **Step 1: Escrever o teste de integração (falha primeiro)**

```ts
// tests/integration/invitations.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createOrganizationWithClient } from '@/server/organizations'
import { inviteMemberWithClient, acceptInvitationWithClient } from '@/server/invitations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function signedInClient(email: string) {
  await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  return client
}

describe('convite de membro', () => {
  it('admin convida, convidado aceita e recebe o papel correto', async () => {
    const suffix = Date.now()
    const adminClient = await signedInClient(`admin-${suffix}@teste.local`)
    const organization = await createOrganizationWithClient(adminClient, 'Empresa Convite')

    const invitedEmail = `convidado-${suffix}@teste.local`
    const invitation = await inviteMemberWithClient(adminClient, organization.id, invitedEmail, 'sdr')

    const invitedClient = await signedInClient(invitedEmail)
    const membership = await acceptInvitationWithClient(invitedClient, invitation.token)

    expect(membership.role).toBe('sdr')
    expect(membership.organization_id).toBe(organization.id)
  })

  it('nao admin nao consegue convidar', async () => {
    const suffix = Date.now()
    const nonAdminClient = await signedInClient(`membro-comum-${suffix}@teste.local`)

    await expect(
      inviteMemberWithClient(nonAdminClient, '00000000-0000-0000-0000-000000000000', 'x@teste.local', 'vendedor')
    ).rejects.toThrow()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/integration/invitations.test.ts`
Expected: FAIL

- [ ] **Step 3: Criar `src/server/invitations.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database } from '@/types/database.types'

export type MembershipRole = Database['public']['Enums']['membership_role']

export async function inviteMemberWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  email: string,
  role: MembershipRole
) {
  const { data: invitation, error } = await supabase.rpc('create_invitation', {
    p_organization_id: organizationId,
    p_email: email,
    p_role: role,
  })

  if (error) throw new Error('Não foi possível criar o convite. Verifique se você é administrador.')

  const admin = createAdminClient()
  await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/invite/${invitation!.token}`,
  })

  return invitation!
}

export async function inviteMember(organizationId: string, email: string, role: MembershipRole) {
  'use server'
  const supabase = await createClient()
  return inviteMemberWithClient(supabase, organizationId, email, role)
}

export async function acceptInvitationWithClient(supabase: SupabaseClient<Database>, token: string) {
  const { data, error } = await supabase.rpc('accept_invitation', { p_token: token })
  if (error) throw new Error(error.message)
  return data!
}

export async function acceptInvitation(token: string) {
  'use server'
  const supabase = await createClient()
  return acceptInvitationWithClient(supabase, token)
}
```

- [ ] **Step 4: Rodar o teste de integração**

Run: `npm run test -- tests/integration/invitations.test.ts`
Expected: PASS (2 testes)

- [ ] **Step 5: Escrever o teste da página de aceite (falha primeiro)**

```tsx
// tests/unit/accept-invitation-page.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import AcceptInvitationPage from '@/app/invite/[token]/page'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useParams: () => ({ token: 'abc-token' }),
  useRouter: () => ({ push }),
}))

const getUser = vi.fn()
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getUser } }),
}))

const acceptInvitation = vi.fn()
vi.mock('@/server/invitations.actions', () => ({
  acceptInvitation: (token: string) => acceptInvitation(token),
}))

describe('AcceptInvitationPage', () => {
  it('pede login quando nao ha sessao', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    render(<AcceptInvitationPage />)
    expect(await screen.findByText(/faça login/i)).toBeInTheDocument()
  })

  it('aceita o convite e redireciona quando ha sessao', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    acceptInvitation.mockResolvedValue({ organization_id: 'org-1', role: 'vendedor' })
    render(<AcceptInvitationPage />)
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledWith('abc-token'))
    expect(await screen.findByText(/convite aceito/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 6: Criar `src/app/invite/[token]/page.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { acceptInvitation } from '@/server/invitations.actions'

type Status = 'checking' | 'needs-login' | 'accepting' | 'accepted' | 'error'

export default function AcceptInvitationPage() {
  const { token } = useParams<{ token: string }>()
  const router = useRouter()
  const [status, setStatus] = useState<Status>('checking')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    async function run() {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()

      if (!user) {
        setStatus('needs-login')
        return
      }

      setStatus('accepting')
      try {
        await acceptInvitation(token)
        setStatus('accepted')
        setTimeout(() => router.push('/'), 1500)
      } catch (error) {
        setStatus('error')
        setErrorMessage(error instanceof Error ? error.message : 'Erro desconhecido.')
      }
    }

    run()
  }, [token, router])

  if (status === 'needs-login') {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm text-gray-700">Faça login com o e-mail que recebeu o convite para continuar.</p>
        <a href={`/login?redirect=/invite/${token}`} className="text-sm font-medium text-accent">Ir para o login</a>
      </div>
    )
  }

  if (status === 'error') {
    return <div className="flex h-screen items-center justify-center text-sm text-danger-600">{errorMessage}</div>
  }

  if (status === 'accepted') {
    return <div className="flex h-screen items-center justify-center text-sm text-success-600">Convite aceito! Redirecionando...</div>
  }

  return <div className="flex h-screen items-center justify-center text-sm text-gray-500">Verificando convite...</div>
}
```

- [ ] **Step 7: Rodar o teste**

Run: `npm run test -- tests/unit/accept-invitation-page.test.tsx`
Expected: PASS (2 testes)

- [ ] **Step 8: Commit**

```bash
git add src/server/invitations.ts src/app/invite tests/integration/invitations.test.ts tests/unit/accept-invitation-page.test.tsx
git commit -m "feat: fluxo de convite de membro (criar, enviar e aceitar)"
```

---

### Task 14: Onboarding (organização → pipeline → convite opcional)

**Files:**
- Create: `src/components/onboarding/onboarding-flow.tsx`, `src/app/onboarding/page.tsx`
- Test: `tests/unit/onboarding-flow.test.tsx`

**Interfaces:**
- Consumes: `createOrganization` (Task 11), `createDefaultPipeline` (Task 12), `inviteMember`/`MembershipRole` (Task 13).
- Produces: componente `OnboardingFlow`, rota `/onboarding`.

- [ ] **Step 1: Escrever o teste (falha primeiro)**

```tsx
// tests/unit/onboarding-flow.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { OnboardingFlow } from '@/components/onboarding/onboarding-flow'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

const createOrganization = vi.fn()
vi.mock('@/server/organizations.actions', () => ({
  createOrganization: (...args: unknown[]) => createOrganization(...args),
}))

const createDefaultPipeline = vi.fn()
vi.mock('@/server/pipelines.actions', () => ({
  createDefaultPipeline: (...args: unknown[]) => createDefaultPipeline(...args),
}))

vi.mock('@/server/invitations.actions', () => ({ inviteMember: vi.fn() }))

describe('OnboardingFlow', () => {
  it('percorre organizacao -> pipeline -> pula o convite e vai para a home', async () => {
    createOrganization.mockResolvedValue({ id: 'org-1', name: 'Steel Fit', slug: 'steel-fit' })
    createDefaultPipeline.mockResolvedValue({ id: 'pipeline-1' })

    render(<OnboardingFlow />)

    await userEvent.type(screen.getByPlaceholderText('Nome da empresa'), 'Steel Fit')
    await userEvent.click(screen.getByRole('button', { name: /continuar/i }))

    expect(await screen.findByText(/crie seu primeiro pipeline/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^continuar$/i }))

    expect(await screen.findByText(/convide seu time/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /pular por enquanto/i }))

    expect(push).toHaveBeenCalledWith('/')
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/onboarding-flow.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/onboarding/onboarding-flow.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createOrganization } from '@/server/organizations.actions'
import { createDefaultPipeline } from '@/server/pipelines.actions'
import { inviteMember } from '@/server/invitations.actions'
import type { MembershipRole } from '@/server/invitations'

type Step = 'organization' | 'pipeline' | 'team'

export function OnboardingFlow() {
  const [step, setStep] = useState<Step>('organization')
  const [organizationId, setOrganizationId] = useState<string | null>(null)
  const [organizationName, setOrganizationName] = useState('')
  const [pipelineName, setPipelineName] = useState('Vendas')
  const [inviteEmail, setInviteEmail] = useState('')
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  function handleCreateOrganization(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      try {
        const organization = await createOrganization(organizationName)
        setOrganizationId(organization.id)
        setStep('pipeline')
      } catch {
        setError('Não foi possível criar sua organização. Tente novamente.')
      }
    })
  }

  function handleCreatePipeline(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      try {
        await createDefaultPipeline(organizationId!, pipelineName)
        setStep('team')
      } catch {
        setError('Não foi possível criar o pipeline. Tente novamente.')
      }
    })
  }

  function handleInvite(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      if (inviteEmail) {
        await inviteMember(organizationId!, inviteEmail, 'vendedor' satisfies MembershipRole)
      }
      router.push('/')
    })
  }

  function handleSkipToHome() {
    router.push('/')
  }

  if (step === 'organization') {
    return (
      <form onSubmit={handleCreateOrganization} className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-lg font-semibold text-gray-900">Como se chama sua empresa?</h1>
        <input required value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} placeholder="Nome da empresa" className="rounded-md border border-gray-200 px-3 py-2 text-sm" />
        {error && <p className="text-xs text-danger-600">{error}</p>}
        <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {isPending ? 'Criando...' : 'Continuar'}
        </button>
      </form>
    )
  }

  if (step === 'pipeline') {
    return (
      <form onSubmit={handleCreatePipeline} className="flex w-full max-w-sm flex-col gap-3">
        <h1 className="text-lg font-semibold text-gray-900">Crie seu primeiro pipeline</h1>
        <p className="text-sm text-gray-500">Já preparamos as etapas padrão de vendas — você pode ajustar depois.</p>
        <input required value={pipelineName} onChange={(e) => setPipelineName(e.target.value)} className="rounded-md border border-gray-200 px-3 py-2 text-sm" />
        {error && <p className="text-xs text-danger-600">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={handleSkipToHome} className="rounded-md px-3 py-2 text-sm text-gray-500">Pular por enquanto</button>
          <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
            {isPending ? 'Criando...' : 'Continuar'}
          </button>
        </div>
      </form>
    )
  }

  return (
    <form onSubmit={handleInvite} className="flex w-full max-w-sm flex-col gap-3">
      <h1 className="text-lg font-semibold text-gray-900">Convide seu time (opcional)</h1>
      <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="E-mail do colega" className="rounded-md border border-gray-200 px-3 py-2 text-sm" />
      <div className="flex gap-2">
        <button type="button" onClick={handleSkipToHome} className="rounded-md px-3 py-2 text-sm text-gray-500">Pular por enquanto</button>
        <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {isPending ? 'Enviando...' : 'Convidar e ir para o CRM'}
        </button>
      </div>
    </form>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/onboarding-flow.test.tsx`
Expected: PASS

- [ ] **Step 5: Criar a página**

```tsx
// src/app/onboarding/page.tsx
import { OnboardingFlow } from '@/components/onboarding/onboarding-flow'

export default function OnboardingPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-25 p-6">
      <OnboardingFlow />
    </div>
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add src/components/onboarding src/app/onboarding tests/unit/onboarding-flow.test.tsx
git commit -m "feat: fluxo de onboarding (organizacao, pipeline, convite opcional)"
```

---

### Task 15: Shell de navegação — Sidebar, Header e layout autenticado

**Files:**
- Create: `src/components/layout/nav-items.ts`, `src/components/layout/sidebar.tsx`, `src/components/layout/header.tsx`, `src/app/api/auth/sign-out/route.ts`
- Test: `tests/unit/sidebar.test.tsx`, `tests/unit/header.test.tsx`

**Interfaces:**
- Consumes: `createClient()` de `@/lib/supabase/server` (Task 8).
- Produces: `NAV_ITEMS: NavItem[]`, `SETTINGS_ITEM: NavItem` (de `@/components/layout/nav-items`, reutilizados pela Task 16); componentes `Sidebar` e `Header` (reutilizados pela Task 16, que monta o layout `(app)` com ambos). Esta task NÃO cria `src/app/(app)/layout.tsx` — ele depende de `CommandPalette`, que só existe a partir da Task 16, e é criado lá para evitar um import quebrado.

- [ ] **Step 1: Criar `src/components/layout/nav-items.ts`**

```ts
import {
  Home, Users, Building2, Handshake, KanbanSquare, CheckSquare,
  Calendar, MessagesSquare, BarChart3, Workflow, Package, Settings, Contact,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = { label: string; href: string; icon: LucideIcon }

export const NAV_ITEMS: NavItem[] = [
  { label: 'Início', href: '/', icon: Home },
  { label: 'Leads', href: '/leads', icon: Contact },
  { label: 'Contatos', href: '/contacts', icon: Users },
  { label: 'Empresas', href: '/companies', icon: Building2 },
  { label: 'Negócios', href: '/deals', icon: Handshake },
  { label: 'Pipeline', href: '/pipeline', icon: KanbanSquare },
  { label: 'Tarefas', href: '/tasks', icon: CheckSquare },
  { label: 'Agenda', href: '/calendar', icon: Calendar },
  { label: 'Conversas', href: '/conversations', icon: MessagesSquare },
  { label: 'Relatórios', href: '/reports', icon: BarChart3 },
  { label: 'Automações', href: '/automations', icon: Workflow },
  { label: 'Produtos', href: '/products', icon: Package },
]

export const SETTINGS_ITEM: NavItem = { label: 'Configurações', href: '/settings', icon: Settings }
```

- [ ] **Step 2: Escrever o teste da Sidebar (falha primeiro)**

```tsx
// tests/unit/sidebar.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Sidebar } from '@/components/layout/sidebar'

vi.mock('next/navigation', () => ({ usePathname: () => '/tasks' }))

describe('Sidebar', () => {
  it('renderiza os itens principais e o de configuracoes', () => {
    render(<Sidebar />)
    expect(screen.getByRole('link', { name: /início/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /tarefas/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /configurações/i })).toBeInTheDocument()
  })

  it('marca a rota atual como ativa', () => {
    render(<Sidebar />)
    expect(screen.getByRole('link', { name: /tarefas/i })).toHaveAttribute('data-active', 'true')
    expect(screen.getByRole('link', { name: /leads/i })).toHaveAttribute('data-active', 'false')
  })

  it('recolhe e esconde os rotulos ao clicar no botao de recolher', async () => {
    render(<Sidebar />)
    await userEvent.click(screen.getByRole('button', { name: /recolher menu/i }))
    expect(screen.queryByText('Tarefas')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 3: Criar `src/components/layout/sidebar.tsx`**

```tsx
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { NAV_ITEMS, SETTINGS_ITEM } from './nav-items'
import { cn } from '@/lib/utils'

export function Sidebar() {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  return (
    <aside
      data-testid="sidebar"
      className={cn(
        'flex h-full flex-col border-r border-gray-200 bg-white transition-all',
        collapsed ? 'w-16' : 'w-60'
      )}
    >
      <nav className="flex-1 space-y-1 p-2">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              data-active={isActive}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50',
                isActive && 'bg-accent-soft text-accent'
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-gray-200 p-2">
        <Link
          href={SETTINGS_ITEM.href}
          data-active={pathname === SETTINGS_ITEM.href}
          className={cn(
            'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50',
            pathname === SETTINGS_ITEM.href && 'bg-accent-soft text-accent'
          )}
        >
          <SETTINGS_ITEM.icon className="h-4 w-4 shrink-0" />
          {!collapsed && <span>{SETTINGS_ITEM.label}</span>}
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          className="mt-1 flex w-full items-center justify-center rounded-md p-2 text-gray-500 hover:bg-gray-50"
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  )
}
```

- [ ] **Step 4: Rodar o teste da Sidebar**

Run: `npm run test -- tests/unit/sidebar.test.tsx`
Expected: PASS (3 testes)

- [ ] **Step 5: Escrever o teste do Header (falha primeiro)**

```tsx
// tests/unit/header.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'

describe('Header', () => {
  it('mostra o nome da organizacao e a busca global', () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" />)
    expect(screen.getByText('Steel Fit Academias')).toBeInTheDocument()
    expect(screen.getByLabelText(/busca global/i)).toBeInTheDocument()
  })

  it('lista as opcoes de entidade no menu Criar', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" />)
    await userEvent.click(screen.getByRole('button', { name: /criar/i }))
    expect(screen.getByRole('menuitem', { name: 'Lead' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Negócio' })).toBeInTheDocument()
  })

  it('mostra estado vazio no popover de notificacoes', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText(/nenhuma notificação/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 6: Criar `src/components/layout/header.tsx`**

```tsx
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Bell, Plus, Search } from 'lucide-react'

const CREATE_OPTIONS = [
  { label: 'Lead', href: '/leads?new=1' },
  { label: 'Contato', href: '/contacts?new=1' },
  { label: 'Empresa', href: '/companies?new=1' },
  { label: 'Negócio', href: '/deals?new=1' },
  { label: 'Tarefa', href: '/tasks?new=1' },
]

export function Header({ userEmail, organizationName }: { userEmail: string; organizationName: string }) {
  const [query, setQuery] = useState('')

  return (
    <header className="flex h-14 items-center justify-between border-b border-gray-200 bg-white px-4">
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Search className="h-4 w-4" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar contatos, negócios, empresas..."
          aria-label="Busca global"
          className="w-72 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
        />
      </div>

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

- [ ] **Step 7: Rodar o teste do Header**

Run: `npm run test -- tests/unit/header.test.tsx`
Expected: PASS (3 testes)

- [ ] **Step 8: Criar a rota de sign-out**

```ts
// src/app/api/auth/sign-out/route.ts
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(request: Request) {
  const supabase = await createClient()
  await supabase.auth.signOut()
  return NextResponse.redirect(new URL('/login', request.url))
}
```

- [ ] **Step 9: Commit (Sidebar, Header e rota de sign-out)**

```bash
git add src/components/layout/nav-items.ts src/components/layout/sidebar.tsx src/components/layout/header.tsx src/app/api/auth/sign-out tests/unit/sidebar.test.tsx tests/unit/header.test.tsx
git commit -m "feat: shell de navegacao (sidebar, header, sign-out)"
```

---

### Task 16: Command Palette (⌘K)

**Files:**
- Create: `src/components/layout/command-palette.tsx`, `src/app/(app)/layout.tsx`
- Test: `tests/unit/command-palette.test.tsx`

**Interfaces:**
- Consumes: `NAV_ITEMS`, `SETTINGS_ITEM`, `Sidebar`, `Header` (Task 15); `CommandDialog`/`CommandInput`/`CommandList`/`CommandItem` de `@/components/ui/command` (shadcn, Task 2); `createClient()` de `@/lib/supabase/server` (Task 8).
- Produces: componente `CommandPalette`; o layout `(app)` que protege as rotas autenticadas e redireciona para `/onboarding` quando o usuário não tem nenhuma organização (consumido pelas Tasks 17 e 18, cujas páginas vivem sob esse grupo de rotas).

- [ ] **Step 1: Escrever o teste (falha primeiro)**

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
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/command-palette.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/layout/command-palette.tsx`**

```tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from '@/components/ui/command'
import { NAV_ITEMS, SETTINGS_ITEM } from './nav-items'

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
Expected: PASS (2 testes)

- [ ] **Step 5: Criar o layout autenticado `src/app/(app)/layout.tsx`**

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
        <Header userEmail={user.email!} organizationName={memberships[0].organizations?.name ?? ''} />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <CommandPalette />
    </div>
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add src/components/layout/command-palette.tsx "src/app/(app)/layout.tsx" tests/unit/command-palette.test.tsx
git commit -m "feat: command palette com navegacao por teclado"
```

---

### Task 17: Página de Configurações (organização, membros, convite)

**Files:**
- Create: `src/app/(app)/settings/page.tsx`, `src/components/settings/invite-member-form.tsx`
- Test: `tests/unit/invite-member-form.test.tsx`

**Interfaces:**
- Consumes: `inviteMember`, `MembershipRole` (Task 13).
- Produces: componente `InviteMemberForm`, rota `/settings` funcional (não é placeholder — é a única página desta fase com funcionalidade real além do shell).

- [ ] **Step 1: Escrever o teste do formulário (falha primeiro)**

```tsx
// tests/unit/invite-member-form.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { InviteMemberForm } from '@/components/settings/invite-member-form'

const inviteMember = vi.fn()
vi.mock('@/server/invitations.actions', () => ({
  inviteMember: (...args: unknown[]) => inviteMember(...args),
}))

describe('InviteMemberForm', () => {
  it('envia o e-mail e o papel selecionado', async () => {
    inviteMember.mockResolvedValue(undefined)
    render(<InviteMemberForm organizationId="org-1" />)

    await userEvent.type(screen.getByLabelText('E-mail'), 'novo@empresa.com')
    await userEvent.selectOptions(screen.getByLabelText('Função'), 'sdr')
    await userEvent.click(screen.getByRole('button', { name: /convidar/i }))

    expect(inviteMember).toHaveBeenCalledWith('org-1', 'novo@empresa.com', 'sdr')
    expect(await screen.findByText(/convite enviado/i)).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/invite-member-form.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/settings/invite-member-form.tsx`**

```tsx
'use client'

import { useState, useTransition } from 'react'
import { inviteMember } from '@/server/invitations.actions'
import type { MembershipRole } from '@/server/invitations'

const ROLE_OPTIONS: { value: MembershipRole; label: string }[] = [
  { value: 'admin', label: 'Administrador' },
  { value: 'gestor', label: 'Gestor' },
  { value: 'vendedor', label: 'Vendedor' },
  { value: 'sdr', label: 'SDR' },
  { value: 'visualizador', label: 'Visualizador' },
]

export function InviteMemberForm({ organizationId }: { organizationId: string }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MembershipRole>('vendedor')
  const [feedback, setFeedback] = useState('')
  const [isPending, startTransition] = useTransition()

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      try {
        await inviteMember(organizationId, email, role)
        setFeedback(`Convite enviado para ${email}.`)
        setEmail('')
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : 'Erro ao enviar convite.')
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2">
      <div className="flex-1">
        <label htmlFor="invite-email" className="mb-1 block text-xs text-gray-500">E-mail</label>
        <input id="invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
      </div>

      <div>
        <label htmlFor="invite-role" className="mb-1 block text-xs text-gray-500">Função</label>
        <select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as MembershipRole)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm">
          {ROLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isPending ? 'Enviando...' : 'Convidar'}
      </button>

      {feedback && <p className="w-full text-xs text-gray-500">{feedback}</p>}
    </form>
  )
}
```

- [ ] **Step 4: Rodar o teste**

Run: `npm run test -- tests/unit/invite-member-form.test.tsx`
Expected: PASS

- [ ] **Step 5: Criar a página `src/app/(app)/settings/page.tsx`**

```tsx
import { createClient } from '@/lib/supabase/server'
import { InviteMemberForm } from '@/components/settings/invite-member-form'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships')
    .select('organization_id, role, organizations(id, name)')
    .eq('user_id', user!.id)
    .single()

  const { data: members } = await supabase
    .from('memberships')
    .select('id, role, profiles(email, full_name)')
    .eq('organization_id', membership!.organization_id)

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <section>
        <h1 className="text-lg font-semibold text-gray-900">{membership?.organizations?.name}</h1>
        <p className="text-sm text-gray-500">Sua função: {membership?.role}</p>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Membros</h2>
        <ul className="divide-y divide-gray-100">
          {members?.map((member) => (
            <li key={member.id} className="flex items-center justify-between py-2 text-sm">
              <span>{member.profiles?.full_name ?? member.profiles?.email}</span>
              <span className="text-gray-500">{member.role}</span>
            </li>
          ))}
        </ul>
      </section>

      {membership?.role === 'admin' && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Convidar membro</h2>
          <InviteMemberForm organizationId={membership.organization_id} />
        </section>
      )}
    </div>
  )
}
```

- [ ] **Step 6: Commit**

```bash
git add "src/app/(app)/settings" src/components/settings tests/unit/invite-member-form.test.tsx
git commit -m "feat: pagina de configuracoes com organizacao, membros e convite"
```

---

### Task 18: Páginas placeholder (Home + demais seções) com empty states

**Files:**
- Create: `src/components/empty-states/placeholder-page.tsx`
- Create: `src/app/(app)/page.tsx`, `src/app/(app)/leads/page.tsx`, `src/app/(app)/contacts/page.tsx`, `src/app/(app)/companies/page.tsx`, `src/app/(app)/deals/page.tsx`, `src/app/(app)/pipeline/page.tsx`, `src/app/(app)/tasks/page.tsx`, `src/app/(app)/calendar/page.tsx`, `src/app/(app)/conversations/page.tsx`, `src/app/(app)/reports/page.tsx`, `src/app/(app)/automations/page.tsx`, `src/app/(app)/products/page.tsx`
- Delete: `src/app/page.tsx` (placeholder temporário da Task 1 — a Home real passa a viver em `src/app/(app)/page.tsx`)
- Test: `tests/unit/placeholder-pages.test.tsx`

**Interfaces:**
- Produces: componente `PlaceholderPage({ title, description })`, reutilizado pelas próximas 8 fases até cada módulo ganhar conteúdo real.

- [ ] **Step 1: Escrever o teste tabular (falha primeiro)**

```tsx
// tests/unit/placeholder-pages.test.tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import HomePage from '@/app/(app)/page'
import LeadsPage from '@/app/(app)/leads/page'
import ContactsPage from '@/app/(app)/contacts/page'
import CompaniesPage from '@/app/(app)/companies/page'
import DealsPage from '@/app/(app)/deals/page'
import PipelinePage from '@/app/(app)/pipeline/page'
import TasksPage from '@/app/(app)/tasks/page'
import CalendarPage from '@/app/(app)/calendar/page'
import ConversationsPage from '@/app/(app)/conversations/page'
import ReportsPage from '@/app/(app)/reports/page'
import AutomationsPage from '@/app/(app)/automations/page'
import ProductsPage from '@/app/(app)/products/page'

const pages = [
  { Component: HomePage, heading: /sua central de trabalho/i },
  { Component: LeadsPage, heading: /você ainda não tem leads/i },
  { Component: ContactsPage, heading: /você ainda não tem contatos/i },
  { Component: CompaniesPage, heading: /você ainda não tem empresas/i },
  { Component: DealsPage, heading: /você ainda não tem negócios/i },
  { Component: PipelinePage, heading: /nenhum pipeline configurado/i },
  { Component: TasksPage, heading: /você não tem tarefas/i },
  { Component: CalendarPage, heading: /sua agenda está vazia/i },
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

- [ ] **Step 2: Confirmar que falha**

Run: `npm run test -- tests/unit/placeholder-pages.test.tsx`
Expected: FAIL

- [ ] **Step 3: Criar `src/components/empty-states/placeholder-page.tsx`**

```tsx
export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-gray-200 p-12 text-center">
      <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
      <p className="max-w-md text-sm text-gray-500">{description}</p>
    </div>
  )
}
```

- [ ] **Step 4: Criar cada página** (todas seguem o mesmo padrão — conteúdo exato de cada uma):

```tsx
// src/app/(app)/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function HomePage() {
  return (
    <PlaceholderPage
      title="Sua central de trabalho vai aparecer aqui"
      description="Em breve: suas tarefas do dia, negócios que precisam de atenção e sua agenda, tudo em um só lugar."
    />
  )
}
```

```tsx
// src/app/(app)/leads/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function LeadsPage() {
  return (
    <PlaceholderPage
      title="Você ainda não tem leads"
      description="Assim que seus leads chegarem ou forem importados, eles vão aparecer aqui organizados por status e responsável."
    />
  )
}
```

```tsx
// src/app/(app)/contacts/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function ContactsPage() {
  return (
    <PlaceholderPage
      title="Você ainda não tem contatos"
      description="Cadastre ou importe contatos para começar a construir seu relacionamento comercial."
    />
  )
}
```

```tsx
// src/app/(app)/companies/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function CompaniesPage() {
  return (
    <PlaceholderPage
      title="Você ainda não tem empresas"
      description="Cadastre as empresas com quem você negocia para agrupar contatos e negócios por conta."
    />
  )
}
```

```tsx
// src/app/(app)/deals/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function DealsPage() {
  return (
    <PlaceholderPage
      title="Você ainda não tem negócios"
      description="Crie sua primeira oportunidade comercial para começar a acompanhar o funil de vendas."
    />
  )
}
```

```tsx
// src/app/(app)/pipeline/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function PipelinePage() {
  return (
    <PlaceholderPage
      title="Nenhum pipeline configurado"
      description="Configure as etapas do seu processo comercial para visualizar seus negócios em formato Kanban."
    />
  )
}
```

```tsx
// src/app/(app)/tasks/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function TasksPage() {
  return (
    <PlaceholderPage
      title="Você não tem tarefas"
      description="Tarefas atrasadas, de hoje e futuras vão aparecer aqui assim que forem criadas."
    />
  )
}
```

```tsx
// src/app/(app)/calendar/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function CalendarPage() {
  return (
    <PlaceholderPage
      title="Sua agenda está vazia"
      description="Reuniões, ligações e follow-ups agendados vão aparecer aqui em formato de calendário."
    />
  )
}
```

```tsx
// src/app/(app)/conversations/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function ConversationsPage() {
  return (
    <PlaceholderPage
      title="Nenhuma conversa por enquanto"
      description="Quando canais de comunicação forem conectados, suas conversas com contatos vão aparecer aqui."
    />
  )
}
```

```tsx
// src/app/(app)/reports/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function ReportsPage() {
  return (
    <PlaceholderPage
      title="Seus relatórios vão aparecer aqui"
      description="Assim que houver dados de negócios e atividades, você poderá acompanhar forecast, funil e performance."
    />
  )
}
```

```tsx
// src/app/(app)/automations/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function AutomationsPage() {
  return (
    <PlaceholderPage
      title="Nenhuma automação criada"
      description="Crie regras de gatilho, condição e ação para automatizar tarefas repetitivas da sua operação comercial."
    />
  )
}
```

```tsx
// src/app/(app)/products/page.tsx
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default function ProductsPage() {
  return (
    <PlaceholderPage
      title="Nenhum produto cadastrado"
      description="Cadastre os produtos e serviços que sua empresa vende para usá-los em negócios e propostas."
    />
  )
}
```

- [ ] **Step 5: Remover o placeholder temporário da Task 1**

```bash
git rm src/app/page.tsx
```

- [ ] **Step 6: Rodar o teste**

Run: `npm run test -- tests/unit/placeholder-pages.test.tsx`
Expected: PASS (12 testes)

- [ ] **Step 7: Rodar a suíte completa antes de seguir**

Run: `npm run test`
Expected: todos os testes anteriores (Tasks 2-17) continuam passando.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat: paginas placeholder com empty states para todas as secoes do CRM"
```

---

### Task 19: Seed de demonstração

**Files:**
- Create: `src/server/seed.ts`, `scripts/seed.ts`
- Modify: `package.json` (script `seed`)
- Test: `tests/integration/seed.test.ts`

**Interfaces:**
- Produces: `runSeed(admin: SupabaseClient<Database>): Promise<{ organizationId: string; created: boolean }>` (testável diretamente); `scripts/seed.ts` como wrapper de CLI.

- [ ] **Step 1: Instalar dependências de execução do script**

```bash
npm install -D tsx dotenv-cli
```

- [ ] **Step 2: Escrever o teste (falha primeiro)**

```ts
// tests/integration/seed.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { runSeed } from '@/server/seed'

const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

describe('runSeed', () => {
  it('cria a organizacao de demonstracao com usuarios e pipeline padrao', async () => {
    const result = await runSeed(admin)
    expect(result.created).toBe(true)

    const { data: pipelines } = await admin
      .from('pipelines')
      .select('id, pipeline_stages(id)')
      .eq('organization_id', result.organizationId)

    expect(pipelines).toHaveLength(1)
    expect(pipelines![0].pipeline_stages).toHaveLength(8)
  })

  it('e idempotente: rodar duas vezes nao duplica a organizacao', async () => {
    const first = await runSeed(admin)
    const second = await runSeed(admin)
    expect(second.created).toBe(false)
    expect(second.organizationId).toBe(first.organizationId)
  })
})
```

- [ ] **Step 3: Confirmar que falha**

Run: `npm run test -- tests/integration/seed.test.ts`
Expected: FAIL

- [ ] **Step 4: Criar `src/server/seed.ts`**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

const DEMO_ORG_NAME = 'Steel Fit Academias'
const DEMO_ORG_SLUG = 'steel-fit-academias'

const DEMO_USERS: { email: string; fullName: string; role: 'admin' | 'gestor' | 'vendedor' }[] = [
  { email: 'carla.mendes@steelfit.demo', fullName: 'Carla Mendes', role: 'admin' },
  { email: 'rafael.souza@steelfit.demo', fullName: 'Rafael Souza', role: 'gestor' },
  { email: 'juliana.alves@steelfit.demo', fullName: 'Juliana Alves', role: 'vendedor' },
  { email: 'thiago.lima@steelfit.demo', fullName: 'Thiago Lima', role: 'vendedor' },
  { email: 'bianca.rocha@steelfit.demo', fullName: 'Bianca Rocha', role: 'vendedor' },
]

const DEFAULT_STAGES = [
  'Novo Lead', 'Contato realizado', 'Qualificado', 'Reunião agendada',
  'Proposta enviada', 'Negociação', 'Fechado ganho', 'Fechado perdido',
]

export async function runSeed(admin: SupabaseClient<Database>) {
  const { data: existingOrg } = await admin
    .from('organizations')
    .select('id')
    .eq('slug', DEMO_ORG_SLUG)
    .maybeSingle()

  if (existingOrg) {
    return { organizationId: existingOrg.id, created: false }
  }

  const { data: organization, error: orgError } = await admin
    .from('organizations')
    .insert({ name: DEMO_ORG_NAME, slug: DEMO_ORG_SLUG })
    .select()
    .single()
  if (orgError) throw orgError

  for (const demoUser of DEMO_USERS) {
    const { data: createdUser, error: userError } = await admin.auth.admin.createUser({
      email: demoUser.email,
      password: 'demo-senha-123',
      email_confirm: true,
      user_metadata: { full_name: demoUser.fullName },
    })
    if (userError) throw userError

    const { error: membershipError } = await admin.from('memberships').insert({
      organization_id: organization.id,
      user_id: createdUser.user.id,
      role: demoUser.role,
    })
    if (membershipError) throw membershipError
  }

  const { data: pipeline, error: pipelineError } = await admin
    .from('pipelines')
    .insert({ organization_id: organization.id, name: 'Vendas' })
    .select()
    .single()
  if (pipelineError) throw pipelineError

  const { error: stagesError } = await admin.from('pipeline_stages').insert(
    DEFAULT_STAGES.map((name, index) => ({ pipeline_id: pipeline.id, name, position: index }))
  )
  if (stagesError) throw stagesError

  return { organizationId: organization.id, created: true }
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npm run test -- tests/integration/seed.test.ts`
Expected: PASS (2 testes)

- [ ] **Step 6: Criar o wrapper de CLI `scripts/seed.ts`**

```ts
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.types'
import { runSeed } from '../src/server/seed'

const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

runSeed(admin)
  .then((result) => {
    console.log(
      result.created
        ? `Organização de demonstração criada (id: ${result.organizationId}).`
        : `Organização de demonstração já existia (id: ${result.organizationId}).`
    )
  })
  .catch((error) => {
    console.error('Erro ao rodar o seed:', error)
    process.exit(1)
  })
```

- [ ] **Step 7: Adicionar o script em `package.json`**

```json
{
  "scripts": {
    "seed": "dotenv -e .env.local -- tsx scripts/seed.ts"
  }
}
```

- [ ] **Step 8: Rodar manualmente contra o Supabase local**

Run: `npm run seed`
Expected: mensagem de organização criada.

- [ ] **Step 9: Commit**

```bash
git add src/server/seed.ts scripts/seed.ts package.json tests/integration/seed.test.ts
git commit -m "feat: seed de demonstracao com organizacao, usuarios e pipeline realistas"
```

---

### Task 20: Teste e2e de ponta a ponta (signup → onboarding → shell)

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/signup-onboarding.spec.ts`
- Modify: `package.json` (script `test:e2e`)

**Interfaces:**
- Consumes: todas as tasks anteriores — este teste comprova que elas funcionam integradas.

- [ ] **Step 1: Instalar o Playwright**

```bash
npm install -D @playwright/test
npx playwright install chromium
```

- [ ] **Step 2: Criar `playwright.config.ts`**

```ts
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:3000' },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
```

- [ ] **Step 3: Escrever o teste e2e**

```ts
// tests/e2e/signup-onboarding.spec.ts
import { test, expect } from '@playwright/test'

test('um novo usuario cria conta, completa o onboarding e chega ao shell do CRM', async ({ page }) => {
  const uniqueEmail = `e2e-${Date.now()}@teste.local`

  await page.goto('/signup')
  await page.getByLabel('Nome completo').fill('Usuário E2E')
  await page.getByLabel('E-mail').fill(uniqueEmail)
  await page.getByLabel('Senha').fill('senha-forte-123')
  await page.getByRole('button', { name: 'Criar conta' }).click()

  await expect(page.getByText('Como se chama sua empresa?')).toBeVisible()
  await page.getByPlaceholder('Nome da empresa').fill('Empresa E2E')
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Crie seu primeiro pipeline')).toBeVisible()
  await page.getByRole('button', { name: 'Continuar' }).click()

  await expect(page.getByText('Convide seu time')).toBeVisible()
  await page.getByRole('button', { name: 'Pular por enquanto' }).click()

  await expect(page).toHaveURL('/')
  await expect(page.getByTestId('sidebar')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Tarefas' })).toBeVisible()
})
```

- [ ] **Step 4: Adicionar o script em `package.json`**

```json
{
  "scripts": {
    "test:e2e": "playwright test"
  }
}
```

- [ ] **Step 5: Rodar o teste e2e contra o Supabase local**

Run: `npm run test:e2e`
Expected: PASS (1 teste)

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts tests/e2e package.json
git commit -m "test: fluxo e2e de signup, onboarding e shell do CRM"
```
