# Fase 5 (Conversas) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Substituir a página placeholder de Conversas por uma central de conversas real — inbox de três colunas (lista / thread / painel de contexto), com composer que "envia" mensagens sem entrega externa, e modelo de dados pronto para adaptadores de canal futuros.

**Architecture:** Tabelas novas `conversations` e `messages` de primeira classe, isoladas por RLS + triggers de validação de posse (molde de `validate_note_record_ownership`). Server Components carregam via RLS e passam dados brutos para funções puras (`src/lib/conversations.ts`) e componentes de apresentação; escrita em `src/server/conversations.ts` (puro, testável) + `conversations.actions.ts` (`'use server'`). Rotas aninhadas: `/conversations` é layout com a coluna da lista, `/conversations/[id]` é a thread. Envio = Server Action que retorna a mensagem criada; o cliente faz merge dedup por `id` e `router.refresh()`. Sem realtime. A timeline 360° do contato/lead/negócio passa a mesclar `messages` sem escrever em `activity_log`.

**Tech Stack:** Next.js 16.3.3 (App Router) · React 19 · TypeScript · Tailwind v4 · shadcn/ui (Radix) · Supabase (Postgres na nuvem, ref `gdcfkwbuturwrxqbrmee`) · Vitest (jsdom) · lucide-react 1.37.

**Spec:** `docs/superpowers/specs/2026-08-31-fase5-conversas-design.md` — leia junto com este plano.

## Global Constraints

- **Server Actions nunca lançam.** Toda action retorna `ActionResult<T>` = `{ ok: true; data: T }` | `{ ok: false; message: string }` (`src/server/action-result.ts`). O componente verifica `result.ok`, nunca `try/catch` em volta. Motivo: o Next.js redige mensagens de erro de Server Action em produção.
- **`'use server'` não divide arquivo com outras exportações.** Padrão obrigatório: `conversations.ts` (funções puras `*WithClient(supabase, ...)`, sem `'use server'`) + `conversations.actions.ts` (`'use server'` como diretiva de arquivo no topo, exporta só as actions async).
- **Isolamento multi-tenant é só RLS + triggers, nunca checagem em código de aplicação.** Toda tabela de negócio carrega `organization_id`. Critério não-negociável: um usuário da org A nunca lê/lista/modifica linha da org B em nenhuma tabela, mesmo via chamada direta ao PostgREST.
- **Teste de isolamento cross-org:** sempre com dois usuários reais em duas organizações reais (nunca "usuário real vs. usuário sem organização"), sempre contra o Supabase da nuvem real (nunca mockando o cliente). Cada cliente Supabase construído com `{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }` (colisão de `localStorage` em jsdom).
- **Fuso horário:** qualquer lógica de "hoje"/"ontem"/tempo relativo que rode em Server Component depende de `process.env.TZ = 'America/Sao_Paulo'` fixado em `next.config.ts`. Não remover essa linha. Usar helpers de `src/lib/dates.ts` (`getLocalDateISO`, etc.), nunca `toISOString()` nem getters UTC de `Date` para comparação de calendário.
- **Design system:** consumir tokens de `src/app/globals.css` (`@theme inline`) — `bg-accent`, `text-accent`, `hover:bg-accent-hover`, `text-danger-600`, cinzas `gray-*`. Não introduzir cores ad-hoc. Manrope (texto) + JetBrains Mono já configuradas. shadcn/ui base Radix.
- **Enum `membership_role`:** `'admin' | 'gestor' | 'vendedor' | 'sdr' | 'visualizador'`. Papéis "visão da organização": `admin`, `gestor`, `visualizador`. Papéis "só o meu": `vendedor`, `sdr`.
- **Migrations:** fonte da verdade em `supabase/migrations/`. Aplicar na nuvem via a ferramenta MCP `mcp__supabase__apply_migration` (name = nome do arquivo sem extensão, query = conteúdo) **ou** `npx supabase db push`. Após aplicar, regenerar tipos: `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`.
- **Rodar um teste isolado:** `npx vitest run tests/caminho/arquivo.test.ts`. Suíte completa: `npm run test`. Build: `npm run build`. Types: `npx tsc --noEmit`.
- **Commits frequentes:** um commit por task no mínimo, direto na `master` (sem worktree, sem remoto — mesmo padrão das Fases 0-4). Mensagens em português. Terminar com:
  `Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>`

---

## Estrutura de arquivos

**Migrations (Create):**
- `supabase/migrations/20260831230000_conversations.sql` — enums `conversation_channel`/`conversation_status`/`message_direction`, tabela `conversations`, índices, RLS, trigger `validate_conversation_subject_ownership`.
- `supabase/migrations/20260831230100_messages.sql` — tabela `messages`, índices, RLS, trigger `validate_message_conversation_ownership`, trigger `sync_conversation_on_message`.

**Lógica pura (Create):**
- `src/lib/conversations.ts` — `CHANNEL_LABELS`, `CHANNEL_ICONS`, `CHANNEL_ORDER`, `defaultInboxFilter`, `filterConversations`, `totalUnread`, tipos derivados dos enums.

**Lógica pura (Modify):**
- `src/lib/dates.ts` — adicionar `formatRelativeTime(iso, now?)`.
- `src/lib/activity-log.ts` — nada muda (a Timeline mescla mensagens sem tocar aqui).

**Servidor (Create):**
- `src/server/conversations.ts` — `createConversationWithClient`, `assignConversationWithClient`, `setConversationStatusWithClient`, `sendMessageWithClient`, `logInboundMessageWithClient`, `markConversationReadWithClient`, `listConversationsForInboxWithClient`, `getConversationThreadWithClient`.
- `src/server/conversations.actions.ts` — `'use server'`; `createConversation`, `assignConversation`, `setConversationStatus`, `sendMessage`, `logInboundMessage`, `markConversationRead`.

**Rotas (Create/Modify):**
- `src/app/(app)/conversations/layout.tsx` (Create) — Server; carrega lista + `currentUserId` + `role`; renderiza `<ConversationList>` + `{children}`.
- `src/app/(app)/conversations/page.tsx` (Modify — hoje é placeholder) — Server; estado vazio + `<NewConversationDialog>` (abre com `?new=1`).
- `src/app/(app)/conversations/[id]/page.tsx` (Create) — Server; carrega conversa + mensagens + contexto do sujeito; renderiza `<ConversationThread>` + `<ConversationSidePanel>`.

**Componentes (Create) — `src/components/conversations/`:**
- `channel-badge.tsx` — ícone + rótulo do canal.
- `conversation-list.tsx` (Client) — seletor de filtro + lista + total não-lidas + botão "Nova conversa".
- `conversation-list-item.tsx` — linha da lista.
- `conversation-thread.tsx` (Client) — bolhas + merge dedup + `router.refresh()` + `markConversationRead` no mount.
- `message-composer.tsx` (Client) — textarea + enviar + popover "registrar recebida".
- `conversation-side-panel.tsx` (Client) — contexto do sujeito + assignee editável + arquivar/reabrir.
- `new-conversation-dialog.tsx` (Client) — combobox contato/lead + seletor de canal.

**Componentes (Modify):**
- `src/components/timeline/timeline.tsx` — prop opcional `messages: TimelineMessageItem[]`, mesclada como `kind: 'message'`.
- `src/components/layout/command-palette.tsx` — ação "Nova conversa".

**Páginas de detalhe (Modify) — query nova de mensagens + prop pra Timeline:**
- `src/app/(app)/contacts/[id]/page.tsx` + `contact-detail-client.tsx`
- `src/app/(app)/leads/[id]/page.tsx` + `lead-detail-client.tsx`
- `src/app/(app)/deals/[id]/page.tsx` + `deal-detail-client.tsx`

**Seed (Modify):**
- `src/server/seed.ts` — criar contatos/leads demo + conversas + mensagens.

**Testes (Create):**
- `tests/integration/conversations-schema.test.ts`
- `tests/integration/messages-schema.test.ts`
- `tests/unit/conversations-lib.test.ts`
- `tests/unit/dates-relative.test.ts`
- `tests/integration/conversations-lifecycle.test.ts`
- `tests/integration/conversations-messages.test.ts`
- `tests/unit/conversation-list.test.tsx`
- `tests/unit/conversation-list-item.test.tsx`
- `tests/unit/new-conversation-dialog.test.tsx`
- `tests/unit/conversation-thread.test.tsx`
- `tests/unit/conversation-side-panel.test.tsx`
- `tests/integration/conversation-timeline.test.ts`

**Testes (Modify):**
- `tests/unit/placeholder-pages.test.tsx` — remover a linha de Conversas.
- `tests/unit/command-palette.test.tsx` — adicionar "Nova conversa".
- `tests/unit/timeline.test.tsx` — casos de item de mensagem.
- `tests/integration/seed.test.ts` — ajustar contagens se afirmar totais.

---

## Task 1: Migration — enums + tabela `conversations`

**Files:**
- Create: `supabase/migrations/20260831230000_conversations.sql`
- Create: `tests/integration/conversations-schema.test.ts`
- Modify: `src/types/database.types.ts` (regenerado)

**Interfaces:**
- Consumes: enums existentes (`membership_role`), tabelas `organizations`, `leads`, `contacts`, `profiles`, função `public.user_organization_ids()`.
- Produces: tabela `conversations` com colunas `id, organization_id, lead_id, contact_id, channel, status, assignee_id, last_message_at, last_message_preview, unread_count, created_at, updated_at`; enums `conversation_channel` (`whatsapp | email | sms | phone | instagram_dm | facebook_messenger | site_chat`), `conversation_status` (`open | closed`), `message_direction` (`inbound | outbound`); trigger `conversations_validate_subject_ownership`.

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260831230000_conversations.sql`:

```sql
create type conversation_channel as enum
  ('whatsapp', 'email', 'sms', 'phone', 'instagram_dm', 'facebook_messenger', 'site_chat');
create type conversation_status as enum ('open', 'closed');
create type message_direction as enum ('inbound', 'outbound');

create table conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  lead_id uuid references leads(id) on delete cascade,
  contact_id uuid references contacts(id) on delete cascade,
  channel conversation_channel not null,
  status conversation_status not null default 'open',
  assignee_id uuid references profiles(id),
  last_message_at timestamptz,
  last_message_preview text,
  unread_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_one_subject check (num_nonnulls(lead_id, contact_id) = 1)
);

create index conversations_organization_id_idx on conversations (organization_id);
create index conversations_contact_id_idx on conversations (contact_id);
create index conversations_lead_id_idx on conversations (lead_id);
create index conversations_assignee_id_idx on conversations (assignee_id);

create unique index conversations_contact_channel_uniq
  on conversations (organization_id, contact_id, channel) where contact_id is not null;
create unique index conversations_lead_channel_uniq
  on conversations (organization_id, lead_id, channel) where lead_id is not null;

alter table conversations enable row level security;

create policy "conversations_select_org" on conversations
  for select using (organization_id in (select public.user_organization_ids()));
create policy "conversations_insert_org" on conversations
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "conversations_update_org" on conversations
  for update using (organization_id in (select public.user_organization_ids()));
create policy "conversations_delete_org" on conversations
  for delete using (organization_id in (select public.user_organization_ids()));

-- A RLS só garante que o organization_id fornecido pertence a uma org do usuário — não que o
-- lead_id/contact_id apontado é dessa mesma org. Mesmo princípio de validate_note_record_ownership.
create function public.validate_conversation_subject_ownership()
returns trigger language plpgsql security definer set search_path = public as $$
declare actual_org_id uuid;
begin
  if new.contact_id is not null then
    select organization_id into actual_org_id from contacts where id = new.contact_id;
  elsif new.lead_id is not null then
    select organization_id into actual_org_id from leads where id = new.lead_id;
  end if;
  if actual_org_id is distinct from new.organization_id then
    raise exception 'Sujeito da conversa não pertence a esta organização';
  end if;
  return new;
end $$;

create trigger conversations_validate_subject_ownership
  before insert or update on conversations
  for each row execute function public.validate_conversation_subject_ownership();
```

- [ ] **Step 2: Aplicar a migration na nuvem**

Aplicar via MCP: `mcp__supabase__apply_migration` com `name: "20260831230000_conversations"` e `query` = o conteúdo do arquivo. (Alternativa: `npx supabase db push`.)

- [ ] **Step 3: Regenerar os tipos**

Run: `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`
Expected: o diff mostra `conversations` em `Tables` e os três enums novos em `Enums`.

- [ ] **Step 4: Escrever o teste de schema**

Criar `tests/integration/conversations-schema.test.ts` (copie o helper de outro teste de integração — ex.: `tests/integration/deals-stage-entered-at.test.ts`):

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

describe('conversations — schema e triggers', () => {
  it('exige exatamente um sujeito, deduplica por (sujeito, canal) e valida posse cross-org', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`conv-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`conv-a-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA } = await client.rpc('create_organization', { org_name: 'Conv A', org_slug: `conv-a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'Conv B', org_slug: `conv-b-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const orgBId = (orgB as { id: string }).id

    const { data: contactA } = await client.from('contacts').insert({ organization_id: orgAId, name: 'Contato A' }).select().single()
    const { data: contactB } = await client.from('contacts').insert({ organization_id: orgBId, name: 'Contato B' }).select().single()

    // sujeito duplo → CHECK falha
    const dupSubject = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, lead_id: contactB!.id, channel: 'whatsapp',
    })
    expect(dupSubject.error).not.toBeNull()

    // nenhum sujeito → CHECK falha
    const noSubject = await client.from('conversations').insert({ organization_id: orgAId, channel: 'whatsapp' })
    expect(noSubject.error).not.toBeNull()

    // conversa válida
    const ok1 = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    }).select().single()
    expect(ok1.error).toBeNull()

    // segunda conversa mesmo (contato, canal) → índice único parcial falha
    const dup = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    })
    expect(dup.error).not.toBeNull()

    // outro canal, mesmo contato → ok
    const okEmail = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'email',
    }).select().single()
    expect(okEmail.error).toBeNull()

    // trigger de posse: organization_id de A com contact_id de B → falha
    const xorg = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactB!.id, channel: 'whatsapp',
    })
    expect(xorg.error).not.toBeNull()
  })
})
```

- [ ] **Step 5: Rodar o teste**

Run: `npx vitest run tests/integration/conversations-schema.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260831230000_conversations.sql src/types/database.types.ts tests/integration/conversations-schema.test.ts
git commit -m "feat: tabela conversations (RLS + trigger de posse do sujeito)"
```

---

## Task 2: Migration — tabela `messages` + triggers de sincronização

**Files:**
- Create: `supabase/migrations/20260831230100_messages.sql`
- Create: `tests/integration/messages-schema.test.ts`
- Modify: `src/types/database.types.ts` (regenerado)

**Interfaces:**
- Consumes: `conversations` (Task 1), `organizations`, `profiles`, `public.user_organization_ids()`.
- Produces: tabela `messages` (`id, organization_id, conversation_id, direction, body, author_id, sent_at, created_at`); triggers `messages_validate_conversation_ownership` e `messages_sync_conversation` (atualiza `conversations.last_message_at`, `last_message_preview`, `unread_count`, `updated_at`).

- [ ] **Step 1: Escrever a migration**

Criar `supabase/migrations/20260831230100_messages.sql`:

```sql
create table messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  direction message_direction not null,
  body text not null,
  author_id uuid references profiles(id),
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index messages_conversation_id_sent_at_idx on messages (conversation_id, sent_at);
create index messages_organization_id_idx on messages (organization_id);

alter table messages enable row level security;

create policy "messages_select_org" on messages
  for select using (organization_id in (select public.user_organization_ids()));
create policy "messages_insert_org" on messages
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "messages_update_org" on messages
  for update using (organization_id in (select public.user_organization_ids()));
create policy "messages_delete_org" on messages
  for delete using (organization_id in (select public.user_organization_ids()));

-- conversation_id tem de ser de uma conversa da mesma organização (a RLS sozinha não garante isso).
create function public.validate_message_conversation_ownership()
returns trigger language plpgsql security definer set search_path = public as $$
declare conv_org_id uuid;
begin
  select organization_id into conv_org_id from conversations where id = new.conversation_id;
  if conv_org_id is distinct from new.organization_id then
    raise exception 'Conversa não pertence a esta organização';
  end if;
  return new;
end $$;

create trigger messages_validate_conversation_ownership
  before insert or update on messages
  for each row execute function public.validate_message_conversation_ownership();

-- Estado derivado na conversa-pai (mesmo espírito dos triggers de sync task<->calendar_event).
create function public.sync_conversation_on_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conversations set
    last_message_at = greatest(coalesce(last_message_at, new.sent_at), new.sent_at),
    last_message_preview = left(new.body, 140),
    unread_count = case when new.direction = 'inbound' then unread_count + 1 else unread_count end,
    updated_at = now()
  where id = new.conversation_id;
  return new;
end $$;

create trigger messages_sync_conversation
  after insert on messages
  for each row execute function public.sync_conversation_on_message();
```

- [ ] **Step 2: Aplicar a migration**

MCP `mcp__supabase__apply_migration` (`name: "20260831230100_messages"`) ou `npx supabase db push`.

- [ ] **Step 3: Regenerar os tipos**

Run: `npx supabase gen types typescript --project-id gdcfkwbuturwrxqbrmee > src/types/database.types.ts`
Expected: `messages` aparece em `Tables`.

- [ ] **Step 4: Escrever o teste**

Criar `tests/integration/messages-schema.test.ts` (mesmo bloco de helpers do Task 1):

```ts
describe('messages — triggers de sincronização e posse', () => {
  it('inbound incrementa unread, outbound não, e atualiza last_message_*', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`msg-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`msg-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Msg A', org_slug: `msg-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato' }).select().single()
    const { data: conv } = await client.from('conversations').insert({
      organization_id: orgId, contact_id: contact!.id, channel: 'whatsapp',
    }).select().single()

    await client.from('messages').insert({
      organization_id: orgId, conversation_id: conv!.id, direction: 'inbound', body: 'Oi, recebi a proposta',
    })
    let { data: afterInbound } = await client.from('conversations').select('*').eq('id', conv!.id).single()
    expect(afterInbound!.unread_count).toBe(1)
    expect(afterInbound!.last_message_preview).toBe('Oi, recebi a proposta')
    expect(afterInbound!.last_message_at).toBeTruthy()

    await client.from('messages').insert({
      organization_id: orgId, conversation_id: conv!.id, direction: 'outbound', body: 'Perfeito, qualquer dúvida me chama',
    })
    let { data: afterOutbound } = await client.from('conversations').select('*').eq('id', conv!.id).single()
    expect(afterOutbound!.unread_count).toBe(1) // não subiu
    expect(afterOutbound!.last_message_preview).toBe('Perfeito, qualquer dúvida me chama')
  })

  it('não aceita message com organization_id diferente do da conversa', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`msg-x-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`msg-x-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await client.rpc('create_organization', { org_name: 'MX A', org_slug: `mx-a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'MX B', org_slug: `mx-b-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const orgBId = (orgB as { id: string }).id
    const { data: contactA } = await client.from('contacts').insert({ organization_id: orgAId, name: 'CA' }).select().single()
    const { data: convA } = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    }).select().single()

    const { error } = await client.from('messages').insert({
      organization_id: orgBId, conversation_id: convA!.id, direction: 'outbound', body: 'x',
    })
    expect(error).not.toBeNull()
  })
})
```

- [ ] **Step 5: Rodar o teste**

Run: `npx vitest run tests/integration/messages-schema.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20260831230100_messages.sql src/types/database.types.ts tests/integration/messages-schema.test.ts
git commit -m "feat: tabela messages + triggers de unread/last_message e posse"
```

---

## Task 3: Lógica pura — `src/lib/conversations.ts`

**Files:**
- Create: `src/lib/conversations.ts`
- Create: `tests/unit/conversations-lib.test.ts`

**Interfaces:**
- Consumes: `Database['public']['Enums']` (Tasks 1-2), `lucide-react`.
- Produces:
  - `type ConversationChannel = Database['public']['Enums']['conversation_channel']`
  - `type ConversationStatus = Database['public']['Enums']['conversation_status']`
  - `type MessageDirection = Database['public']['Enums']['message_direction']`
  - `type InboxRole = Database['public']['Enums']['membership_role']`
  - `type InboxFilter = 'mine' | 'unassigned' | 'all'`
  - `const CHANNEL_LABELS: Record<ConversationChannel, string>`
  - `const CHANNEL_ICONS: Record<ConversationChannel, LucideIcon>`
  - `const CHANNEL_ORDER: ConversationChannel[]`
  - `function defaultInboxFilter(role: InboxRole): InboxFilter`
  - `function filterConversations<T extends FilterableConversation>(list: T[], opts: { filter: InboxFilter; currentUserId: string }): T[]` — onde `FilterableConversation = { assigneeId: string | null; lastMessageAt: string | null; createdAt: string }`
  - `function totalUnread(list: { unreadCount: number }[]): number`

- [ ] **Step 1: Escrever os testes**

Criar `tests/unit/conversations-lib.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import {
  defaultInboxFilter, filterConversations, totalUnread, CHANNEL_LABELS, CHANNEL_ORDER,
} from '@/lib/conversations'

const base = (over: Partial<{ id: string; assigneeId: string | null; lastMessageAt: string | null; createdAt: string; unreadCount: number }>) => ({
  id: 'x', assigneeId: null, lastMessageAt: null, createdAt: '2026-08-01T00:00:00Z', unreadCount: 0, ...over,
})

describe('defaultInboxFilter', () => {
  it('papéis de visão da organização abrem em "all"', () => {
    expect(defaultInboxFilter('admin')).toBe('all')
    expect(defaultInboxFilter('gestor')).toBe('all')
    expect(defaultInboxFilter('visualizador')).toBe('all')
  })
  it('vendedor e sdr abrem em "mine"', () => {
    expect(defaultInboxFilter('vendedor')).toBe('mine')
    expect(defaultInboxFilter('sdr')).toBe('mine')
  })
})

describe('filterConversations', () => {
  const me = 'user-me'
  const list = [
    base({ id: 'a', assigneeId: me, lastMessageAt: '2026-08-10T00:00:00Z' }),
    base({ id: 'b', assigneeId: 'user-other', lastMessageAt: '2026-08-20T00:00:00Z' }),
    base({ id: 'c', assigneeId: null, lastMessageAt: null, createdAt: '2026-08-05T00:00:00Z' }),
  ]

  it('"mine" traz só as atribuídas a mim', () => {
    expect(filterConversations(list, { filter: 'mine', currentUserId: me }).map((c) => c.id)).toEqual(['a'])
  })
  it('"unassigned" traz só as sem responsável', () => {
    expect(filterConversations(list, { filter: 'unassigned', currentUserId: me }).map((c) => c.id)).toEqual(['c'])
  })
  it('"all" traz tudo, ordenado por lastMessageAt desc com nulls por último', () => {
    expect(filterConversations(list, { filter: 'all', currentUserId: me }).map((c) => c.id)).toEqual(['b', 'a', 'c'])
  })
  it('desempata por createdAt desc quando lastMessageAt é igual/ausente', () => {
    const two = [
      base({ id: 'x', lastMessageAt: null, createdAt: '2026-08-01T00:00:00Z' }),
      base({ id: 'y', lastMessageAt: null, createdAt: '2026-08-09T00:00:00Z' }),
    ]
    expect(filterConversations(two, { filter: 'all', currentUserId: me }).map((c) => c.id)).toEqual(['y', 'x'])
  })
})

describe('totalUnread', () => {
  it('soma unreadCount', () => {
    expect(totalUnread([{ unreadCount: 2 }, { unreadCount: 0 }, { unreadCount: 5 }])).toBe(7)
  })
})

describe('CHANNEL_LABELS / CHANNEL_ORDER', () => {
  it('todo canal tem rótulo e o ORDER cobre todos', () => {
    for (const ch of CHANNEL_ORDER) expect(CHANNEL_LABELS[ch]).toBeTruthy()
    expect(CHANNEL_ORDER).toHaveLength(7)
  })
})
```

- [ ] **Step 2: Rodar (deve falhar)**

Run: `npx vitest run tests/unit/conversations-lib.test.ts`
Expected: FAIL — `Cannot find module '@/lib/conversations'`.

- [ ] **Step 3: Implementar**

Criar `src/lib/conversations.ts`:

```ts
import { MessageCircle, Mail, MessageSquare, Phone, Instagram, Facebook, Globe, type LucideIcon } from 'lucide-react'
import type { Database } from '@/types/database.types'

export type ConversationChannel = Database['public']['Enums']['conversation_channel']
export type ConversationStatus = Database['public']['Enums']['conversation_status']
export type MessageDirection = Database['public']['Enums']['message_direction']
export type InboxRole = Database['public']['Enums']['membership_role']
export type InboxFilter = 'mine' | 'unassigned' | 'all'

export const CHANNEL_LABELS: Record<ConversationChannel, string> = {
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  sms: 'SMS',
  phone: 'Telefone',
  instagram_dm: 'Instagram',
  facebook_messenger: 'Messenger',
  site_chat: 'Chat do site',
}

export const CHANNEL_ICONS: Record<ConversationChannel, LucideIcon> = {
  whatsapp: MessageCircle,
  email: Mail,
  sms: MessageSquare,
  phone: Phone,
  instagram_dm: Instagram,
  facebook_messenger: Facebook,
  site_chat: Globe,
}

export const CHANNEL_ORDER: ConversationChannel[] = [
  'whatsapp', 'email', 'sms', 'phone', 'instagram_dm', 'facebook_messenger', 'site_chat',
]

const ORG_WIDE_ROLES: InboxRole[] = ['admin', 'gestor', 'visualizador']

export function defaultInboxFilter(role: InboxRole): InboxFilter {
  return ORG_WIDE_ROLES.includes(role) ? 'all' : 'mine'
}

type FilterableConversation = { assigneeId: string | null; lastMessageAt: string | null; createdAt: string }

export function filterConversations<T extends FilterableConversation>(
  list: T[],
  { filter, currentUserId }: { filter: InboxFilter; currentUserId: string },
): T[] {
  const filtered = list.filter((c) => {
    if (filter === 'mine') return c.assigneeId === currentUserId
    if (filter === 'unassigned') return c.assigneeId === null
    return true
  })
  return filtered.sort((a, b) => {
    const at = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0
    const bt = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0
    if (at !== bt) return bt - at
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
}

export function totalUnread(list: { unreadCount: number }[]): number {
  return list.reduce((sum, c) => sum + c.unreadCount, 0)
}
```

> Se `lucide-react` 1.37 não exportar `Facebook`/`Instagram` com esses nomes, rode `node -e "console.log(Object.keys(require('lucide-react')).filter(k => /face|insta/i.test(k)))"` e ajuste (ex.: usar `MessageCircle` para `facebook_messenger`). Não bloqueie a task por isso.

- [ ] **Step 4: Rodar (deve passar)**

Run: `npx vitest run tests/unit/conversations-lib.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/conversations.ts tests/unit/conversations-lib.test.ts
git commit -m "feat: lib pura de conversas (canais, filtro por papel, unread)"
```

---

## Task 4: Servidor — ciclo de vida da conversa

**Files:**
- Create: `src/server/conversations.ts` (parcial — funções deste task)
- Create: `src/server/conversations.actions.ts` (parcial)
- Create: `tests/integration/conversations-lifecycle.test.ts`

**Interfaces:**
- Consumes: `createClient` de `@/lib/supabase/server`, `ActionResult` de `./action-result`, `ConversationChannel`/`ConversationStatus` de `@/lib/conversations`, tipos regenerados.
- Produces (em `conversations.ts`):
  - `type ConversationRow = Database['public']['Tables']['conversations']['Row']`
  - `createConversationWithClient(supabase, organizationId: string, input: { subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel }): Promise<ConversationRow>` — devolve a conversa existente se já houver uma para `(org, sujeito, canal)`; senão cria com `assignee_id = owner_id` do sujeito.
  - `assignConversationWithClient(supabase, conversationId: string, assigneeId: string | null): Promise<ConversationRow>`
  - `setConversationStatusWithClient(supabase, conversationId: string, status: ConversationStatus): Promise<ConversationRow>`
- Produces (em `conversations.actions.ts`): `createConversation`, `assignConversation`, `setConversationStatus` (todas `ActionResult<...>`).

- [ ] **Step 1: Escrever o teste**

Criar `tests/integration/conversations-lifecycle.test.ts` (helpers do Task 1). Importa **as funções puras** (`*WithClient`) e passa o client logado — mesmo padrão de `tests/integration/*-actions.test.ts` para as puras:

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createConversationWithClient, assignConversationWithClient, setConversationStatusWithClient,
} from '@/server/conversations'

// ... helpers createConfirmedUser / signIn (iguais ao Task 1) ...

describe('conversas — ciclo de vida', () => {
  it('cria herdando o responsável do contato e deduplica por (contato, canal)', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`life-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`life-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Life', org_slug: `life-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts')
      .insert({ organization_id: orgId, name: 'Contato', owner_id: user.id }).select().single()

    const conv1 = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })
    expect(conv1.assignee_id).toBe(user.id)

    const conv2 = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })
    expect(conv2.id).toBe(conv1.id) // devolveu a existente, não criou outra

    const { count } = await client.from('conversations')
      .select('*', { count: 'exact', head: true }).eq('contact_id', contact!.id)
    expect(count).toBe(1)
  })

  it('assign e status alteram a conversa', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`life2-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`life2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Life2', org_slug: `life2-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'Lead' }).select().single()

    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'lead', subjectId: lead!.id, channel: 'email',
    })
    expect(conv.assignee_id).toBeNull() // lead sem owner_id

    const assigned = await assignConversationWithClient(client as never, conv.id, user.id)
    expect(assigned.assignee_id).toBe(user.id)
    const unassigned = await assignConversationWithClient(client as never, conv.id, null)
    expect(unassigned.assignee_id).toBeNull()

    const closed = await setConversationStatusWithClient(client as never, conv.id, 'closed')
    expect(closed.status).toBe('closed')
  })

  it('não cria conversa com sujeito de outra organização', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`life3-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`life3-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await client.rpc('create_organization', { org_name: 'L3A', org_slug: `l3a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'L3B', org_slug: `l3b-${suffix}` })
    const { data: contactB } = await client.from('contacts')
      .insert({ organization_id: (orgB as { id: string }).id, name: 'CB' }).select().single()

    await expect(createConversationWithClient(client as never, (orgA as { id: string }).id, {
      subjectType: 'contact', subjectId: contactB!.id, channel: 'whatsapp',
    })).rejects.toThrow()
  })
})
```

- [ ] **Step 2: Rodar (deve falhar)**

Run: `npx vitest run tests/integration/conversations-lifecycle.test.ts`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 3: Implementar `conversations.ts`**

Criar `src/server/conversations.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ConversationChannel, ConversationStatus } from '@/lib/conversations'

export type ConversationRow = Database['public']['Tables']['conversations']['Row']
export type MessageRow = Database['public']['Tables']['messages']['Row']

export async function createConversationWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: { subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel },
): Promise<ConversationRow> {
  const subjectColumn = input.subjectType === 'lead' ? 'lead_id' : 'contact_id'

  const { data: existing, error: existingError } = await supabase
    .from('conversations')
    .select('*')
    .eq('organization_id', organizationId)
    .eq(subjectColumn, input.subjectId)
    .eq('channel', input.channel)
    .maybeSingle()
  if (existingError) throw new Error('Não foi possível carregar a conversa.')
  if (existing) return existing

  const table = input.subjectType === 'lead' ? 'leads' : 'contacts'
  const { data: subject } = await supabase.from(table).select('owner_id').eq('id', input.subjectId).maybeSingle()

  const { data, error } = await supabase
    .from('conversations')
    .insert({
      organization_id: organizationId,
      [subjectColumn]: input.subjectId,
      channel: input.channel,
      assignee_id: subject?.owner_id ?? null,
    })
    .select()
    .single()
  if (error) throw new Error('Não foi possível criar a conversa.')
  return data
}

export async function assignConversationWithClient(
  supabase: SupabaseClient<Database>,
  conversationId: string,
  assigneeId: string | null,
): Promise<ConversationRow> {
  const { data, error } = await supabase
    .from('conversations')
    .update({ assignee_id: assigneeId, updated_at: new Date().toISOString() })
    .eq('id', conversationId)
    .select()
    .single()
  if (error) throw new Error('Não foi possível alterar o responsável da conversa.')
  return data
}

export async function setConversationStatusWithClient(
  supabase: SupabaseClient<Database>,
  conversationId: string,
  status: ConversationStatus,
): Promise<ConversationRow> {
  const { data, error } = await supabase
    .from('conversations')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', conversationId)
    .select()
    .single()
  if (error) throw new Error('Não foi possível alterar o status da conversa.')
  return data
}
```

- [ ] **Step 4: Implementar `conversations.actions.ts`**

Criar `src/server/conversations.actions.ts`:

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createConversationWithClient, assignConversationWithClient, setConversationStatusWithClient,
  type ConversationRow,
} from './conversations'
import type { ConversationChannel, ConversationStatus } from '@/lib/conversations'
import type { ActionResult } from './action-result'

export async function createConversation(
  organizationId: string,
  input: { subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel },
): Promise<ActionResult<ConversationRow>> {
  try {
    const supabase = await createClient()
    const data = await createConversationWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function assignConversation(
  conversationId: string, assigneeId: string | null,
): Promise<ActionResult<ConversationRow>> {
  try {
    const supabase = await createClient()
    const data = await assignConversationWithClient(supabase, conversationId, assigneeId)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function setConversationStatus(
  conversationId: string, status: ConversationStatus,
): Promise<ActionResult<ConversationRow>> {
  try {
    const supabase = await createClient()
    const data = await setConversationStatusWithClient(supabase, conversationId, status)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npx vitest run tests/integration/conversations-lifecycle.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/server/conversations.ts src/server/conversations.actions.ts tests/integration/conversations-lifecycle.test.ts
git commit -m "feat: server actions de ciclo de vida de conversa (criar/atribuir/status)"
```

---

## Task 5: Servidor — mensagens

**Files:**
- Modify: `src/server/conversations.ts`
- Modify: `src/server/conversations.actions.ts`
- Create: `tests/integration/conversations-messages.test.ts`

**Interfaces:**
- Consumes: `ConversationRow`/`MessageRow` do Task 4.
- Produces (em `conversations.ts`):
  - `sendMessageWithClient(supabase, conversationId: string, authorId: string, body: string): Promise<MessageRow>` — insere `outbound`.
  - `logInboundMessageWithClient(supabase, conversationId: string, body: string, sentAt: string): Promise<MessageRow>` — insere `inbound`, `author_id = null`.
  - `markConversationReadWithClient(supabase, conversationId: string): Promise<void>` — `unread_count = 0`.
  - helper interno `resolveConversationOrgId(supabase, conversationId): Promise<string>` (lê `organization_id` da conversa — `messages` exige a coluna e o trigger valida).
- Produces (em `conversations.actions.ts`): `sendMessage(conversationId, body)`, `logInboundMessage(conversationId, body, sentAt)`, `markConversationRead(conversationId)`. `sendMessage`/`logInboundMessage` validam `body.trim()` não-vazio e retornam `{ ok: false, message: 'A mensagem não pode ficar em branco.' }` se vazio. `sendMessage` deriva `authorId` de `supabase.auth.getUser()`.

- [ ] **Step 1: Escrever o teste**

Criar `tests/integration/conversations-messages.test.ts` (helpers do Task 1):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createConversationWithClient, sendMessageWithClient, logInboundMessageWithClient,
  markConversationReadWithClient,
} from '@/server/conversations'

// ... helpers ...

describe('conversas — mensagens', () => {
  it('sendMessage grava outbound e devolve a mensagem criada', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`m1-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`m1-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'M1', org_slug: `m1-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })

    const msg = await sendMessageWithClient(client as never, conv.id, user.id, 'Bom dia!')
    expect(msg.direction).toBe('outbound')
    expect(msg.body).toBe('Bom dia!')
    expect(msg.author_id).toBe(user.id)
    expect(msg.conversation_id).toBe(conv.id)
  })

  it('logInboundMessage aceita data no passado e markConversationRead zera o contador', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`m2-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`m2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'M2', org_slug: `m2-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'email',
    })

    const past = '2026-08-20T13:00:00.000Z'
    const inbound = await logInboundMessageWithClient(client as never, conv.id, 'Recebi seu e-mail', past)
    expect(inbound.direction).toBe('inbound')
    expect(new Date(inbound.sent_at).toISOString()).toBe(past)

    let { data: convAfter } = await client.from('conversations').select('unread_count').eq('id', conv.id).single()
    expect(convAfter!.unread_count).toBe(1)

    await markConversationReadWithClient(client as never, conv.id)
    let { data: convRead } = await client.from('conversations').select('unread_count').eq('id', conv.id).single()
    expect(convRead!.unread_count).toBe(0)
  })

  it('um cliente da org B não consegue mandar mensagem numa conversa da org A', async () => {
    const suffix = Date.now()
    const userA = await createConfirmedUser(`m3a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`m3a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`m3b-${suffix}@teste.local`, 'senha-teste-123')
    const clientB = await signIn(`m3b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'M3A', org_slug: `m3a-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const { data: contactA } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'CA' }).select().single()
    const conv = await createConversationWithClient(clientA as never, orgAId, {
      subjectType: 'contact', subjectId: contactA!.id, channel: 'whatsapp',
    })
    const { data: orgB } = await clientB.rpc('create_organization', { org_name: 'M3B', org_slug: `m3b-${suffix}` })

    // B nem enxerga a conversa
    const { data: seen } = await clientB.from('conversations').select('*').eq('id', conv.id)
    expect(seen).toEqual([])
    // e não consegue inserir mensagem nela
    await expect(sendMessageWithClient(clientB as never, conv.id, userA.id, 'invasão')).rejects.toThrow()
  })
})
```

- [ ] **Step 2: Rodar (deve falhar)**

Run: `npx vitest run tests/integration/conversations-messages.test.ts`
Expected: FAIL — funções não exportadas.

- [ ] **Step 3: Implementar em `conversations.ts`**

Adicionar ao final de `src/server/conversations.ts`:

```ts
async function resolveConversationOrgId(
  supabase: SupabaseClient<Database>,
  conversationId: string,
): Promise<string> {
  const { data, error } = await supabase
    .from('conversations').select('organization_id').eq('id', conversationId).maybeSingle()
  if (error || !data) throw new Error('Conversa não encontrada.')
  return data.organization_id
}

export async function sendMessageWithClient(
  supabase: SupabaseClient<Database>,
  conversationId: string,
  authorId: string,
  body: string,
): Promise<MessageRow> {
  const organizationId = await resolveConversationOrgId(supabase, conversationId)
  const { data, error } = await supabase
    .from('messages')
    .insert({
      organization_id: organizationId,
      conversation_id: conversationId,
      direction: 'outbound',
      body,
      author_id: authorId,
    })
    .select()
    .single()
  if (error) throw new Error('Não foi possível enviar a mensagem.')
  return data
}

export async function logInboundMessageWithClient(
  supabase: SupabaseClient<Database>,
  conversationId: string,
  body: string,
  sentAt: string,
): Promise<MessageRow> {
  const organizationId = await resolveConversationOrgId(supabase, conversationId)
  const { data, error } = await supabase
    .from('messages')
    .insert({
      organization_id: organizationId,
      conversation_id: conversationId,
      direction: 'inbound',
      body,
      author_id: null,
      sent_at: sentAt,
    })
    .select()
    .single()
  if (error) throw new Error('Não foi possível registrar a mensagem recebida.')
  return data
}

export async function markConversationReadWithClient(
  supabase: SupabaseClient<Database>,
  conversationId: string,
): Promise<void> {
  const { error } = await supabase
    .from('conversations').update({ unread_count: 0 }).eq('id', conversationId)
  if (error) throw new Error('Não foi possível marcar a conversa como lida.')
}
```

- [ ] **Step 4: Implementar em `conversations.actions.ts`**

Adicionar (e importar as novas funções + `MessageRow`):

```ts
export async function sendMessage(
  conversationId: string, body: string,
): Promise<ActionResult<MessageRow>> {
  try {
    if (!body.trim()) return { ok: false, message: 'A mensagem não pode ficar em branco.' }
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, message: 'Sessão expirada. Entre novamente.' }
    const data = await sendMessageWithClient(supabase, conversationId, user.id, body.trim())
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function logInboundMessage(
  conversationId: string, body: string, sentAt: string,
): Promise<ActionResult<MessageRow>> {
  try {
    if (!body.trim()) return { ok: false, message: 'A mensagem não pode ficar em branco.' }
    const supabase = await createClient()
    const data = await logInboundMessageWithClient(supabase, conversationId, body.trim(), sentAt)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function markConversationRead(conversationId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await markConversationReadWithClient(supabase, conversationId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
```

- [ ] **Step 5: Rodar o teste**

Run: `npx vitest run tests/integration/conversations-messages.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/server/conversations.ts src/server/conversations.actions.ts tests/integration/conversations-messages.test.ts
git commit -m "feat: server actions de mensagens (enviar, registrar recebida, marcar lida)"
```

---

## Task 6: `formatRelativeTime` + `<ChannelBadge>` + `<ConversationListItem>`

**Files:**
- Modify: `src/lib/dates.ts`
- Create: `tests/unit/dates-relative.test.ts`
- Create: `src/components/conversations/channel-badge.tsx`
- Create: `src/components/conversations/conversation-list-item.tsx`
- Create: `tests/unit/conversation-list-item.test.tsx`

**Interfaces:**
- Produces:
  - `formatRelativeTime(iso: string, now?: Date): string` em `src/lib/dates.ts` — "agora", "há 5 min", "há 3 h", "ontem", "há 4 d", ou data curta `dd/mm` se > 7 dias.
  - `<ChannelBadge channel={ConversationChannel} />` — `<span>` com ícone + `CHANNEL_LABELS[channel]`.
  - `type ConversationListItemData = { id: string; subjectName: string; channel: ConversationChannel; lastMessagePreview: string | null; lastMessageAt: string | null; unreadCount: number; assigneeName: string | null }`
  - `<ConversationListItem data={ConversationListItemData} href={string} active={boolean} />`

- [ ] **Step 1: Teste de `formatRelativeTime`**

Criar `tests/unit/dates-relative.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { formatRelativeTime } from '@/lib/dates'

const now = new Date('2026-08-31T12:00:00Z')

describe('formatRelativeTime', () => {
  it('menos de 1 min → "agora"', () => {
    expect(formatRelativeTime('2026-08-31T11:59:40Z', now)).toBe('agora')
  })
  it('minutos', () => {
    expect(formatRelativeTime('2026-08-31T11:45:00Z', now)).toBe('há 15 min')
  })
  it('horas', () => {
    expect(formatRelativeTime('2026-08-31T09:00:00Z', now)).toBe('há 3 h')
  })
  it('ontem', () => {
    expect(formatRelativeTime('2026-08-30T10:00:00Z', now)).toBe('ontem')
  })
  it('dias', () => {
    expect(formatRelativeTime('2026-08-28T10:00:00Z', now)).toBe('há 3 d')
  })
  it('mais de 7 dias → data curta', () => {
    expect(formatRelativeTime('2026-08-01T10:00:00Z', now)).toMatch(/^\d{2}\/\d{2}$/)
  })
})
```

- [ ] **Step 2: Rodar (falha)**

Run: `npx vitest run tests/unit/dates-relative.test.ts` — FAIL (`formatRelativeTime` não exportado).

- [ ] **Step 3: Implementar em `src/lib/dates.ts`**

Adicionar ao final:

```ts
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const diffMs = now.getTime() - then.getTime()
  const min = Math.floor(diffMs / 60_000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `há ${hours} h`
  const days = Math.floor(hours / 24)
  if (days === 1) return 'ontem'
  if (days <= 7) return `há ${days} d`
  const dd = String(then.getDate()).padStart(2, '0')
  const mm = String(then.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}`
}
```

- [ ] **Step 4: Rodar (passa)**

Run: `npx vitest run tests/unit/dates-relative.test.ts` — PASS.

- [ ] **Step 5: Implementar `<ChannelBadge>`**

Criar `src/components/conversations/channel-badge.tsx`:

```tsx
import { CHANNEL_LABELS, CHANNEL_ICONS, type ConversationChannel } from '@/lib/conversations'

export function ChannelBadge({ channel }: { channel: ConversationChannel }) {
  const Icon = CHANNEL_ICONS[channel]
  return (
    <span className="inline-flex items-center gap-1 text-xs text-gray-500">
      <Icon className="h-3 w-3" aria-hidden />
      {CHANNEL_LABELS[channel]}
    </span>
  )
}
```

- [ ] **Step 6: Teste de `<ConversationListItem>`**

Criar `tests/unit/conversation-list-item.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ConversationListItem } from '@/components/conversations/conversation-list-item'

const base = {
  id: 'c1', subjectName: 'João Silva', channel: 'whatsapp' as const,
  lastMessagePreview: 'Recebi a proposta', lastMessageAt: new Date().toISOString(),
  unreadCount: 0, assigneeName: 'Vinicius',
}

describe('ConversationListItem', () => {
  it('mostra nome, canal e preview', () => {
    render(<ConversationListItem data={base} href="/conversations/c1" active={false} />)
    expect(screen.getByText('João Silva')).toBeInTheDocument()
    expect(screen.getByText('WhatsApp')).toBeInTheDocument()
    expect(screen.getByText('Recebi a proposta')).toBeInTheDocument()
  })
  it('mostra o marcador de não-lidas quando unreadCount > 0', () => {
    render(<ConversationListItem data={{ ...base, unreadCount: 3 }} href="/c" active={false} />)
    expect(screen.getByLabelText('3 mensagens não lidas')).toBeInTheDocument()
  })
  it('não mostra marcador quando unreadCount é 0', () => {
    render(<ConversationListItem data={base} href="/c" active={false} />)
    expect(screen.queryByLabelText(/não lidas/)).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 7: Rodar (falha)**

Run: `npx vitest run tests/unit/conversation-list-item.test.tsx` — FAIL.

- [ ] **Step 8: Implementar `<ConversationListItem>`**

Criar `src/components/conversations/conversation-list-item.tsx`:

```tsx
import Link from 'next/link'
import { ChannelBadge } from './channel-badge'
import { formatRelativeTime } from '@/lib/dates'
import type { ConversationChannel } from '@/lib/conversations'

export type ConversationListItemData = {
  id: string
  subjectName: string
  channel: ConversationChannel
  lastMessagePreview: string | null
  lastMessageAt: string | null
  unreadCount: number
  assigneeName: string | null
}

export function ConversationListItem({
  data, href, active,
}: {
  data: ConversationListItemData
  href: string
  active: boolean
}) {
  return (
    <Link
      href={href}
      className={`block border-b border-gray-100 px-3 py-2.5 text-sm hover:bg-gray-50 ${active ? 'bg-gray-50' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`truncate ${data.unreadCount > 0 ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>
          {data.subjectName}
        </span>
        <span className="shrink-0 text-xs text-gray-400">
          {data.lastMessageAt ? formatRelativeTime(data.lastMessageAt) : ''}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2">
        <span className="truncate text-xs text-gray-500">{data.lastMessagePreview ?? 'Sem mensagens ainda'}</span>
        {data.unreadCount > 0 && (
          <span
            aria-label={`${data.unreadCount} mensagens não lidas`}
            className="shrink-0 rounded-full bg-accent px-1.5 text-xs font-medium text-white"
          >
            {data.unreadCount}
          </span>
        )}
      </div>
      <div className="mt-1"><ChannelBadge channel={data.channel} /></div>
    </Link>
  )
}
```

- [ ] **Step 9: Rodar (passa)**

Run: `npx vitest run tests/unit/conversation-list-item.test.tsx tests/unit/dates-relative.test.ts` — PASS.

- [ ] **Step 10: Commit**

```bash
git add src/lib/dates.ts src/components/conversations/channel-badge.tsx src/components/conversations/conversation-list-item.tsx tests/unit/dates-relative.test.ts tests/unit/conversation-list-item.test.tsx
git commit -m "feat: formatRelativeTime + ChannelBadge + ConversationListItem"
```

---

## Task 7: `<ConversationList>` (coluna esquerda)

**Files:**
- Create: `src/components/conversations/conversation-list.tsx`
- Create: `tests/unit/conversation-list.test.tsx`

**Interfaces:**
- Consumes: `ConversationListItemData` (Task 6), `filterConversations`, `totalUnread`, `defaultInboxFilter`, `InboxFilter`, `InboxRole` (Task 3).
- Produces:
  - `type ConversationListEntry = ConversationListItemData & { assigneeId: string | null; createdAt: string }`
  - `<ConversationList conversations={ConversationListEntry[]} currentUserId={string} role={InboxRole} activeId={string | null} onNewConversation={() => void} />` (Client Component). Estado local: `filter`, inicializado por `defaultInboxFilter(role)`. Renderiza os três botões de filtro (Minhas / Não atribuídas / Todas), o total de não-lidas, um `<ConversationListItem>` por conversa filtrada, e um botão "Nova conversa" que chama `onNewConversation`.

- [ ] **Step 1: Teste**

Criar `tests/unit/conversation-list.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConversationList } from '@/components/conversations/conversation-list'

const mk = (over: Partial<Parameters<typeof ConversationList>[0]['conversations'][number]>) => ({
  id: 'c1', subjectName: 'João', channel: 'whatsapp' as const, lastMessagePreview: 'oi',
  lastMessageAt: '2026-08-20T10:00:00Z', unreadCount: 0, assigneeName: null,
  assigneeId: null, createdAt: '2026-08-01T00:00:00Z', ...over,
})

describe('ConversationList', () => {
  it('vendedor abre no filtro "Minhas"', () => {
    render(
      <ConversationList
        conversations={[mk({ id: 'a', assigneeId: 'me' }), mk({ id: 'b', assigneeId: 'other', subjectName: 'Maria' })]}
        currentUserId="me" role="vendedor" activeId={null} onNewConversation={vi.fn()}
      />,
    )
    expect(screen.getByText('João')).toBeInTheDocument()
    expect(screen.queryByText('Maria')).not.toBeInTheDocument()
  })

  it('gestor abre em "Todas" e trocar de filtro muda a lista', async () => {
    render(
      <ConversationList
        conversations={[mk({ id: 'a', assigneeId: 'me' }), mk({ id: 'b', assigneeId: null, subjectName: 'Sem dono' })]}
        currentUserId="me" role="gestor" activeId={null} onNewConversation={vi.fn()}
      />,
    )
    expect(screen.getByText('João')).toBeInTheDocument()
    expect(screen.getByText('Sem dono')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Não atribuídas' }))
    expect(screen.queryByText('João')).not.toBeInTheDocument()
    expect(screen.getByText('Sem dono')).toBeInTheDocument()
  })

  it('mostra o total de não-lidas e dispara onNewConversation', async () => {
    const onNew = vi.fn()
    render(
      <ConversationList
        conversations={[mk({ unreadCount: 2 }), mk({ id: 'c2', unreadCount: 3, subjectName: 'B' })]}
        currentUserId="me" role="gestor" activeId={null} onNewConversation={onNew}
      />,
    )
    expect(screen.getByText(/5/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /nova conversa/i }))
    expect(onNew).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Rodar (falha)** — `npx vitest run tests/unit/conversation-list.test.tsx`

- [ ] **Step 3: Implementar**

Criar `src/components/conversations/conversation-list.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { ConversationListItem, type ConversationListItemData } from './conversation-list-item'
import {
  filterConversations, totalUnread, defaultInboxFilter,
  type InboxFilter, type InboxRole,
} from '@/lib/conversations'

export type ConversationListEntry = ConversationListItemData & {
  assigneeId: string | null
  createdAt: string
}

const FILTERS: { key: InboxFilter; label: string }[] = [
  { key: 'mine', label: 'Minhas' },
  { key: 'unassigned', label: 'Não atribuídas' },
  { key: 'all', label: 'Todas' },
]

export function ConversationList({
  conversations, currentUserId, role, activeId, onNewConversation,
}: {
  conversations: ConversationListEntry[]
  currentUserId: string
  role: InboxRole
  activeId: string | null
  onNewConversation: () => void
}) {
  const [filter, setFilter] = useState<InboxFilter>(() => defaultInboxFilter(role))
  const visible = filterConversations(conversations, { filter, currentUserId })
  const unread = totalUnread(visible)

  return (
    <div className="flex h-full flex-col border-r border-gray-200">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 p-3">
        <h1 className="text-sm font-semibold text-gray-900">
          Conversas{unread > 0 && <span className="ml-1 rounded-full bg-accent px-1.5 text-xs text-white">{unread}</span>}
        </h1>
        <button
          type="button" onClick={onNewConversation}
          className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50"
        >
          <Plus className="h-3 w-3" /> Nova conversa
        </button>
      </div>
      <div className="flex gap-1 border-b border-gray-200 p-2">
        {FILTERS.map((f) => (
          <button
            key={f.key} type="button" onClick={() => setFilter(f.key)}
            className={`rounded-md px-2 py-1 text-xs ${filter === f.key ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <p className="p-4 text-center text-xs text-gray-400">Nenhuma conversa neste filtro.</p>
        ) : (
          visible.map((c) => (
            <ConversationListItem
              key={c.id} data={c} href={`/conversations/${c.id}`} active={c.id === activeId}
            />
          ))
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 4: Rodar (passa)** — `npx vitest run tests/unit/conversation-list.test.tsx`

- [ ] **Step 5: Commit**

```bash
git add src/components/conversations/conversation-list.tsx tests/unit/conversation-list.test.tsx
git commit -m "feat: ConversationList com filtro por papel e total de nao-lidas"
```

---

## Task 8: `<NewConversationDialog>`

**Files:**
- Create: `src/components/conversations/new-conversation-dialog.tsx`
- Create: `tests/unit/new-conversation-dialog.test.tsx`

**Interfaces:**
- Consumes: `Dialog*` de `@/components/ui/dialog`, `CHANNEL_ORDER`/`CHANNEL_LABELS` (Task 3).
- Produces:
  - `type NewConversationSubject = { type: 'lead' | 'contact'; id: string; name: string }`
  - `<NewConversationDialog open={boolean} onOpenChange={(o: boolean) => void} subjects={NewConversationSubject[]} onCreate={(input: { subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel }) => Promise<{ ok: true; id: string } | { ok: false; message: string }>} />` — ao `ok`, o componente chama `onOpenChange(false)`; o **pai** é quem navega (a prop `onCreate` devolve o id).

- [ ] **Step 1: Teste**

Criar `tests/unit/new-conversation-dialog.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NewConversationDialog } from '@/components/conversations/new-conversation-dialog'

const subjects = [
  { type: 'contact' as const, id: 'c1', name: 'João Silva' },
  { type: 'lead' as const, id: 'l1', name: 'Maria Lead' },
]

describe('NewConversationDialog', () => {
  it('cria a conversa com sujeito e canal escolhidos', async () => {
    const onCreate = vi.fn().mockResolvedValue({ ok: true, id: 'new-conv' })
    const onOpenChange = vi.fn()
    render(<NewConversationDialog open onOpenChange={onOpenChange} subjects={subjects} onCreate={onCreate} />)

    await userEvent.selectOptions(screen.getByLabelText('Contato ou lead'), 'contact:c1')
    await userEvent.selectOptions(screen.getByLabelText('Canal'), 'email')
    await userEvent.click(screen.getByRole('button', { name: /iniciar conversa/i }))

    expect(onCreate).toHaveBeenCalledWith({ subjectType: 'contact', subjectId: 'c1', channel: 'email' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('mostra a mensagem de erro quando onCreate falha', async () => {
    const onCreate = vi.fn().mockResolvedValue({ ok: false, message: 'Falhou aqui' })
    render(<NewConversationDialog open onOpenChange={vi.fn()} subjects={subjects} onCreate={onCreate} />)
    await userEvent.selectOptions(screen.getByLabelText('Contato ou lead'), 'lead:l1')
    await userEvent.click(screen.getByRole('button', { name: /iniciar conversa/i }))
    expect(await screen.findByText('Falhou aqui')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar (falha)** — `npx vitest run tests/unit/new-conversation-dialog.test.tsx`

- [ ] **Step 3: Implementar**

Criar `src/components/conversations/new-conversation-dialog.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { CHANNEL_ORDER, CHANNEL_LABELS, type ConversationChannel } from '@/lib/conversations'

export type NewConversationSubject = { type: 'lead' | 'contact'; id: string; name: string }

export function NewConversationDialog({
  open, onOpenChange, subjects, onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  subjects: NewConversationSubject[]
  onCreate: (input: {
    subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel
  }) => Promise<{ ok: true; id: string } | { ok: false; message: string }>
}) {
  const [subjectKey, setSubjectKey] = useState('')
  const [channel, setChannel] = useState<ConversationChannel>('whatsapp')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!subjectKey) { setError('Escolha um contato ou lead.'); return }
    const [type, id] = subjectKey.split(':') as ['lead' | 'contact', string]
    setSubmitting(true)
    const result = await onCreate({ subjectType: type, subjectId: id, channel })
    setSubmitting(false)
    if (!result.ok) { setError(result.message); return }
    setError('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nova conversa</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="nc-subject" className="block text-xs text-gray-500">Contato ou lead</label>
            <select
              id="nc-subject" value={subjectKey} onChange={(e) => setSubjectKey(e.target.value)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            >
              <option value="">Selecione…</option>
              {subjects.map((s) => (
                <option key={`${s.type}:${s.id}`} value={`${s.type}:${s.id}`}>
                  {s.name} {s.type === 'lead' ? '(lead)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="nc-channel" className="block text-xs text-gray-500">Canal</label>
            <select
              id="nc-channel" value={channel} onChange={(e) => setChannel(e.target.value as ConversationChannel)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            >
              {CHANNEL_ORDER.map((ch) => <option key={ch} value={ch}>{CHANNEL_LABELS[ch]}</option>)}
            </select>
          </div>
          {error && <p className="text-xs text-danger-600">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {submitting ? 'Criando…' : 'Iniciar conversa'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
```

- [ ] **Step 4: Rodar (passa)** — `npx vitest run tests/unit/new-conversation-dialog.test.tsx`

> Se o mock de `Dialog` do projeto não renderizar conteúdo quando `open` (checar `tests/unit` que já testam dialogs, ex.: algum que usa `TaskFormDialog`), siga o mesmo padrão que esses testes usam.

- [ ] **Step 5: Commit**

```bash
git add src/components/conversations/new-conversation-dialog.tsx tests/unit/new-conversation-dialog.test.tsx
git commit -m "feat: NewConversationDialog (contato/lead + canal)"
```

---

## Task 9: Casca da inbox — `layout.tsx` + `page.tsx` + limpeza de testes de placeholder

**Files:**
- Create: `src/app/(app)/conversations/layout.tsx`
- Modify: `src/app/(app)/conversations/page.tsx`
- Create: `src/app/(app)/conversations/conversations-shell.tsx` (Client — junta `<ConversationList>` + `<NewConversationDialog>` + navegação)
- Modify: `src/components/layout/command-palette.tsx`
- Modify: `tests/unit/placeholder-pages.test.tsx`
- Modify: `tests/unit/command-palette.test.tsx`

**Interfaces:**
- Consumes: `listConversationsForInboxWithClient` (definir neste task em `src/server/conversations.ts`), `<ConversationList>` (Task 7), `<NewConversationDialog>` (Task 8), `createConversation` action (Task 4).
- Produces (em `conversations.ts`):
  - `listConversationsForInboxWithClient(supabase, organizationId: string): Promise<ConversationListEntry[]>` — join do sujeito (`contacts(name)` / `leads(name)`) e do assignee (`profiles(full_name, email)`); mapeia para `ConversationListEntry` (`subjectName` = nome do contato/lead, `assigneeName` = `full_name ?? email ?? null`).
  - `listInboxSubjectsWithClient(supabase, organizationId: string): Promise<NewConversationSubject[]>` — contatos + leads da org (`id, name`), ordenados por nome, marcados com `type`.
- Produces: `<ConversationsShell conversations role currentUserId subjects activeId startOpen />` (Client) — renderiza `<ConversationList>`, controla o dialog (aberto se `startOpen`), e no `onCreate` chama a action `createConversation` e `router.push('/conversations/' + id)`.

- [ ] **Step 1: Implementar as funções de leitura em `conversations.ts`**

Adicionar a `src/server/conversations.ts`:

```ts
import type { ConversationListEntry } from '@/components/conversations/conversation-list'
import type { NewConversationSubject } from '@/components/conversations/new-conversation-dialog'
import type { ConversationChannel } from '@/lib/conversations'

export async function listConversationsForInboxWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<ConversationListEntry[]> {
  const { data, error } = await supabase
    .from('conversations')
    .select('id, channel, last_message_preview, last_message_at, unread_count, assignee_id, created_at, contacts(name), leads(name), profiles(full_name, email)')
    .eq('organization_id', organizationId)
  if (error) throw new Error('Não foi possível carregar as conversas.')
  return (data ?? []).map((row) => {
    const contact = row.contacts as unknown as { name: string } | null
    const lead = row.leads as unknown as { name: string } | null
    const assignee = row.profiles as unknown as { full_name: string | null; email: string } | null
    return {
      id: row.id,
      subjectName: contact?.name ?? lead?.name ?? 'Sem nome',
      channel: row.channel as ConversationChannel,
      lastMessagePreview: row.last_message_preview,
      lastMessageAt: row.last_message_at,
      unreadCount: row.unread_count,
      assigneeName: assignee ? (assignee.full_name ?? assignee.email) : null,
      assigneeId: row.assignee_id,
      createdAt: row.created_at,
    }
  })
}

export async function listInboxSubjectsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<NewConversationSubject[]> {
  const [{ data: contacts }, { data: leads }] = await Promise.all([
    supabase.from('contacts').select('id, name').eq('organization_id', organizationId).order('name'),
    supabase.from('leads').select('id, name').eq('organization_id', organizationId).order('name'),
  ])
  return [
    ...(contacts ?? []).map((c) => ({ type: 'contact' as const, id: c.id, name: c.name })),
    ...(leads ?? []).map((l) => ({ type: 'lead' as const, id: l.id, name: l.name })),
  ]
}
```

> Se o join `profiles(full_name, email)` via `assignee_id` não resolver automaticamente (a FK é `assignee_id → profiles(id)`), use o hint explícito: `profiles!conversations_assignee_id_fkey(full_name, email)`. Confira o nome real da constraint no diff da migration do Task 1 (`conversations_assignee_id_fkey`).

- [ ] **Step 2: Implementar `<ConversationsShell>`**

Criar `src/app/(app)/conversations/conversations-shell.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ConversationList, type ConversationListEntry } from '@/components/conversations/conversation-list'
import { NewConversationDialog, type NewConversationSubject } from '@/components/conversations/new-conversation-dialog'
import { createConversation } from '@/server/conversations.actions'
import type { InboxRole } from '@/lib/conversations'

export function ConversationsShell({
  conversations, role, currentUserId, subjects, activeId, startOpen,
}: {
  conversations: ConversationListEntry[]
  role: InboxRole
  currentUserId: string
  subjects: NewConversationSubject[]
  activeId: string | null
  startOpen: boolean
}) {
  const router = useRouter()
  const [dialogOpen, setDialogOpen] = useState(startOpen)

  return (
    <>
      <ConversationList
        conversations={conversations}
        currentUserId={currentUserId}
        role={role}
        activeId={activeId}
        onNewConversation={() => setDialogOpen(true)}
      />
      <NewConversationDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        subjects={subjects}
        onCreate={async (input) => {
          const result = await createConversation(
            // organizationId é derivado no server via a própria conversa? Não — a action exige.
            // Passe organizationId como primeiro arg: veja Step 3, a shell recebe organizationId.
            input.organizationId as never, // substituído no Step 3
            input,
          )
          if (!result.ok) return { ok: false as const, message: result.message }
          router.refresh()
          router.push(`/conversations/${result.data.id}`)
          return { ok: true as const, id: result.data.id }
        }}
      />
    </>
  )
}
```

> **Corrija no Step 3:** `createConversation(organizationId, input)` precisa do `organizationId`. Adicione `organizationId: string` às props de `<ConversationsShell>` e passe `organizationId` (não `input.organizationId`). O bloco acima marca o ponto; a versão final da prop e da chamada está no Step 3.

- [ ] **Step 3: Finalizar `<ConversationsShell>` com `organizationId`**

Reescreva o arquivo com a prop correta:

```tsx
'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ConversationList, type ConversationListEntry } from '@/components/conversations/conversation-list'
import { NewConversationDialog, type NewConversationSubject } from '@/components/conversations/new-conversation-dialog'
import { createConversation } from '@/server/conversations.actions'
import type { InboxRole } from '@/lib/conversations'

export function ConversationsShell({
  organizationId, conversations, role, currentUserId, subjects, activeId, startOpen,
}: {
  organizationId: string
  conversations: ConversationListEntry[]
  role: InboxRole
  currentUserId: string
  subjects: NewConversationSubject[]
  activeId: string | null
  startOpen: boolean
}) {
  const router = useRouter()
  const [dialogOpen, setDialogOpen] = useState(startOpen)

  return (
    <>
      <ConversationList
        conversations={conversations} currentUserId={currentUserId} role={role}
        activeId={activeId} onNewConversation={() => setDialogOpen(true)}
      />
      <NewConversationDialog
        open={dialogOpen} onOpenChange={setDialogOpen} subjects={subjects}
        onCreate={async (input) => {
          const result = await createConversation(organizationId, input)
          if (!result.ok) return { ok: false as const, message: result.message }
          router.refresh()
          router.push(`/conversations/${result.data.id}`)
          return { ok: true as const, id: result.data.id }
        }}
      />
    </>
  )
}
```

- [ ] **Step 4: Implementar `layout.tsx`**

Criar `src/app/(app)/conversations/layout.tsx`:

```tsx
import { createClient } from '@/lib/supabase/server'
import {
  listConversationsForInboxWithClient, listInboxSubjectsWithClient,
} from '@/server/conversations'
import { ConversationsShell } from './conversations-shell'

export default async function ConversationsLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id, role')
    .eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const [conversations, subjects] = await Promise.all([
    listConversationsForInboxWithClient(supabase, organizationId),
    listInboxSubjectsWithClient(supabase, organizationId),
  ])

  return (
    <div className="grid h-[calc(100vh-4rem)] grid-cols-[320px_1fr]">
      <ConversationsShell
        organizationId={organizationId}
        conversations={conversations}
        role={membership!.role}
        currentUserId={user!.id}
        subjects={subjects}
        activeId={null}
        startOpen={false}
      />
      <div className="overflow-hidden">{children}</div>
    </div>
  )
}
```

> **Nota sobre `activeId`:** layouts nesta versão do Next não recebem `params`. O `<ConversationList>` marca a linha ativa via `usePathname()` internamente — ajuste `<ConversationListItem active>` para comparar `usePathname()` com o href. **Alternativa mais simples (use esta):** em `conversation-list.tsx`, importe `usePathname` e calcule `activeId` do último segmento; remova a prop `activeId` de `<ConversationList>`/`<ConversationsShell>`/`layout`. Faça essa simplificação agora.
> Ajuste o teste do Task 7 se remover a prop (troque `activeId={null}` por nada e, se um caso testava `active`, use `vi.mock('next/navigation', ...)` com `usePathname`).
> A altura `4rem` assume header de 64px — confira em `src/components/layout/header.tsx` e ajuste.

- [ ] **Step 5: Implementar `page.tsx` (estado vazio)**

Substituir `src/app/(app)/conversations/page.tsx`:

```tsx
import { MessagesSquare } from 'lucide-react'

export default async function ConversationsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>
}) {
  await searchParams // o `?new=1` é lido pela shell via searchParams no layout? Não — ver nota.
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-gray-400">
      <MessagesSquare className="h-8 w-8" aria-hidden />
      <p className="text-sm">Selecione uma conversa à esquerda ou inicie uma nova.</p>
    </div>
  )
}
```

> **`?new=1`:** como o layout não vê `searchParams` e a `page` não deve conter a shell (a shell está no layout), a forma mais simples é: o botão "Nova conversa" do command palette navega para `/conversations?new=1`; a `page.tsx` lê `searchParams.new` e, se `=== '1'`, renderiza um pequeno client `<OpenNewConversationOnMount />` que dispara um evento/estado. **Simplificação aprovada (use esta):** dropar o parâmetro `?new=1`. O command palette navega só para `/conversations`; criar conversa é sempre pelo botão na lista. Remova `searchParams` da `page.tsx`. Menos partes móveis, mescla com a decisão 8 da spec (o botão "Nova conversa" vive na lista).

Versão final de `page.tsx`:

```tsx
import { MessagesSquare } from 'lucide-react'

export default function ConversationsPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-gray-400">
      <MessagesSquare className="h-8 w-8" aria-hidden />
      <p className="text-sm">Selecione uma conversa à esquerda ou inicie uma nova.</p>
    </div>
  )
}
```

- [ ] **Step 6: Command palette — "Nova conversa" some; manter só navegação**

`src/components/layout/command-palette.tsx` já lista "Conversas" em NAV_ITEMS (grupo Navegar). **Não** adicionar ação de criação (sem `?new=1`). Nenhuma mudança de código necessária aqui — pular a modificação do command palette.

> Removido do escopo: a modificação de `command-palette.tsx` e de `tests/unit/command-palette.test.tsx`. Ajuste os "Files" mentais: command palette fica intocado.

- [ ] **Step 7: Limpar `placeholder-pages.test.tsx`**

Editar `tests/unit/placeholder-pages.test.tsx` — remover a linha de `ConversationsPage`:

```tsx
import ReportsPage from '@/app/(app)/reports/page'
import AutomationsPage from '@/app/(app)/automations/page'
import ProductsPage from '@/app/(app)/products/page'

const pages = [
  { Component: ReportsPage, heading: /seus relatórios vão aparecer aqui/i },
  { Component: AutomationsPage, heading: /nenhuma automação criada/i },
  { Component: ProductsPage, heading: /nenhum produto cadastrado/i },
]
```

(remover o `import ConversationsPage` e sua entrada no array.)

- [ ] **Step 8: Rodar os testes afetados + build**

Run: `npx vitest run tests/unit/placeholder-pages.test.tsx tests/unit/conversation-list.test.tsx`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: sem erros novos em `conversations/`.

- [ ] **Step 9: Commit**

```bash
git add src/app/(app)/conversations/ src/server/conversations.ts src/components/conversations/conversation-list.tsx tests/unit/placeholder-pages.test.tsx tests/unit/conversation-list.test.tsx
git commit -m "feat: casca da inbox de conversas (layout + lista + estado vazio)"
```

---

## Task 10: `<MessageComposer>` + `<ConversationThread>`

**Files:**
- Create: `src/components/conversations/message-composer.tsx`
- Create: `src/components/conversations/conversation-thread.tsx`
- Create: `tests/unit/conversation-thread.test.tsx`

**Interfaces:**
- Consumes: `sendMessage`, `logInboundMessage`, `markConversationRead` actions (Task 5); `<ChannelBadge>` (Task 6).
- Produces:
  - `type ThreadMessage = { id: string; direction: 'inbound' | 'outbound'; body: string; sentAt: string; authorName: string | null }`
  - `<MessageComposer onSend={(body: string) => Promise<{ ok: boolean; message?: string }>} onLogInbound={(body: string, sentAt: string) => Promise<{ ok: boolean; message?: string }>} />`
  - `<ConversationThread conversationId={string} channel={ConversationChannel} initialMessages={ThreadMessage[]} />` — mantém `appended: ThreadMessage[]` em estado; a lista renderizada é `dedupById([...initialMessages, ...appended])` ordenada por `sentAt` asc; `useEffect(() => { markConversationRead(conversationId) }, [conversationId])`; após `onSend`/`onLogInbound` `ok`, faz `router.refresh()` (o dedup por id garante que a mensagem apensada localmente não duplique quando o refresh trouxer os dados do servidor).

- [ ] **Step 1: Teste**

Criar `tests/unit/conversation-thread.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConversationThread } from '@/components/conversations/conversation-thread'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))

const sendMessage = vi.fn()
const logInboundMessage = vi.fn()
const markConversationRead = vi.fn().mockResolvedValue({ ok: true })
vi.mock('@/server/conversations.actions', () => ({
  sendMessage: (...a: unknown[]) => sendMessage(...a),
  logInboundMessage: (...a: unknown[]) => logInboundMessage(...a),
  markConversationRead: (...a: unknown[]) => markConversationRead(...a),
}))

const initial = [
  { id: 'm1', direction: 'inbound' as const, body: 'Oi', sentAt: '2026-08-20T10:00:00Z', authorName: null },
  { id: 'm2', direction: 'outbound' as const, body: 'Olá!', sentAt: '2026-08-20T10:05:00Z', authorName: 'Vinicius' },
]

beforeEach(() => { vi.clearAllMocks(); markConversationRead.mockResolvedValue({ ok: true }) })

describe('ConversationThread', () => {
  it('marca a conversa como lida ao montar', () => {
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    expect(markConversationRead).toHaveBeenCalledWith('c1')
  })

  it('renderiza as mensagens em ordem cronológica', () => {
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    const bubbles = screen.getAllByTestId('message-bubble')
    expect(bubbles[0]).toHaveTextContent('Oi')
    expect(bubbles[1]).toHaveTextContent('Olá!')
  })

  it('enviar apende a mensagem retornada e não duplica no refresh', async () => {
    sendMessage.mockResolvedValue({ ok: true, data: { id: 'm3', direction: 'outbound', body: 'Nova', sent_at: '2026-08-20T10:10:00Z', author_id: 'u1' } })
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await userEvent.type(screen.getByPlaceholderText(/escreva/i), 'Nova')
    await userEvent.click(screen.getByRole('button', { name: /enviar/i }))
    expect(sendMessage).toHaveBeenCalledWith('c1', 'Nova')
    expect(screen.getAllByTestId('message-bubble')).toHaveLength(3)
    expect(refresh).toHaveBeenCalled()
    // simular o refresh trazendo a mesma msg: re-render com initialMessages incluindo m3
    // (o dedup é testado na função pura abaixo)
  })

  it('mostra erro quando o envio falha', async () => {
    sendMessage.mockResolvedValue({ ok: false, message: 'Deu ruim' })
    render(<ConversationThread conversationId="c1" channel="whatsapp" initialMessages={initial} />)
    await userEvent.type(screen.getByPlaceholderText(/escreva/i), 'x')
    await userEvent.click(screen.getByRole('button', { name: /enviar/i }))
    expect(await screen.findByText('Deu ruim')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar (falha)** — `npx vitest run tests/unit/conversation-thread.test.tsx`

- [ ] **Step 3: Implementar `<MessageComposer>`**

Criar `src/components/conversations/message-composer.tsx`:

```tsx
'use client'

import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export function MessageComposer({
  onSend, onLogInbound,
}: {
  onSend: (body: string) => Promise<{ ok: boolean; message?: string }>
  onLogInbound: (body: string, sentAt: string) => Promise<{ ok: boolean; message?: string }>
}) {
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const [inboundBody, setInboundBody] = useState('')
  const [inboundAt, setInboundAt] = useState('')
  const [inboundOpen, setInboundOpen] = useState(false)

  async function handleSend(event: React.FormEvent) {
    event.preventDefault()
    if (!body.trim()) return
    setSending(true)
    const result = await onSend(body.trim())
    setSending(false)
    if (!result.ok) { setError(result.message ?? 'Não foi possível enviar.'); return }
    setError('')
    setBody('')
  }

  async function handleLogInbound(event: React.FormEvent) {
    event.preventDefault()
    if (!inboundBody.trim()) return
    const iso = inboundAt ? new Date(inboundAt).toISOString() : new Date().toISOString()
    const result = await onLogInbound(inboundBody.trim(), iso)
    if (!result.ok) { setError(result.message ?? 'Não foi possível registrar.'); return }
    setError('')
    setInboundBody(''); setInboundAt(''); setInboundOpen(false)
  }

  return (
    <div className="border-t border-gray-200 p-3">
      {error && <p className="mb-1 text-xs text-danger-600">{error}</p>}
      <form onSubmit={handleSend} className="flex items-end gap-2">
        <textarea
          value={body} onChange={(e) => setBody(e.target.value)}
          placeholder="Escreva uma resposta…" rows={2}
          className="flex-1 resize-none rounded-md border border-gray-200 px-3 py-2 text-sm"
        />
        <button
          type="submit" disabled={sending}
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {sending ? 'Enviando…' : 'Enviar'}
        </button>
      </form>
      <Popover open={inboundOpen} onOpenChange={setInboundOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="mt-2 text-xs text-gray-500 hover:text-gray-700 hover:underline">
            Registrar mensagem recebida
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72 space-y-2">
          <form onSubmit={handleLogInbound} className="space-y-2">
            <label htmlFor="inbound-body" className="block text-xs text-gray-500">Texto recebido</label>
            <textarea
              id="inbound-body" value={inboundBody} onChange={(e) => setInboundBody(e.target.value)} rows={2}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            />
            <label htmlFor="inbound-at" className="block text-xs text-gray-500">Quando (opcional)</label>
            <input
              id="inbound-at" type="datetime-local" value={inboundAt} onChange={(e) => setInboundAt(e.target.value)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            />
            <button type="submit" className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">
              Registrar
            </button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  )
}
```

- [ ] **Step 4: Implementar `<ConversationThread>`**

Criar `src/components/conversations/conversation-thread.tsx`:

```tsx
'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChannelBadge } from './channel-badge'
import { MessageComposer } from './message-composer'
import { sendMessage, logInboundMessage, markConversationRead } from '@/server/conversations.actions'
import { formatRelativeTime } from '@/lib/dates'
import type { ConversationChannel } from '@/lib/conversations'
import type { MessageRow } from '@/server/conversations'

export type ThreadMessage = {
  id: string
  direction: 'inbound' | 'outbound'
  body: string
  sentAt: string
  authorName: string | null
}

function toThreadMessage(row: MessageRow, authorName: string | null): ThreadMessage {
  return { id: row.id, direction: row.direction, body: row.body, sentAt: row.sent_at, authorName }
}

function dedupById(messages: ThreadMessage[]): ThreadMessage[] {
  const seen = new Map<string, ThreadMessage>()
  for (const m of messages) seen.set(m.id, m)
  return [...seen.values()].sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime())
}

export function ConversationThread({
  conversationId, channel, initialMessages,
}: {
  conversationId: string
  channel: ConversationChannel
  initialMessages: ThreadMessage[]
}) {
  const router = useRouter()
  const [appended, setAppended] = useState<ThreadMessage[]>([])

  useEffect(() => {
    setAppended([])
    markConversationRead(conversationId)
  }, [conversationId])

  const messages = dedupById([...initialMessages, ...appended])

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-gray-200 p-3">
        <ChannelBadge channel={channel} />
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {messages.map((m) => (
          <div
            key={m.id} data-testid="message-bubble"
            className={`max-w-[70%] rounded-lg px-3 py-2 text-sm ${
              m.direction === 'outbound' ? 'ml-auto bg-accent text-white' : 'bg-gray-100 text-gray-800'
            }`}
          >
            <p>{m.body}</p>
            <p className={`mt-1 text-xs ${m.direction === 'outbound' ? 'text-white/70' : 'text-gray-400'}`}>
              {m.authorName ? `${m.authorName} · ` : ''}{formatRelativeTime(m.sentAt)}
            </p>
          </div>
        ))}
      </div>
      <MessageComposer
        onSend={async (text) => {
          const result = await sendMessage(conversationId, text)
          if (!result.ok) return { ok: false, message: result.message }
          setAppended((prev) => [...prev, toThreadMessage(result.data, 'Você')])
          router.refresh()
          return { ok: true }
        }}
        onLogInbound={async (text, sentAt) => {
          const result = await logInboundMessage(conversationId, text, sentAt)
          if (!result.ok) return { ok: false, message: result.message }
          setAppended((prev) => [...prev, toThreadMessage(result.data, null)])
          router.refresh()
          return { ok: true }
        }}
      />
    </div>
  )
}
```

- [ ] **Step 5: Rodar (passa)** — `npx vitest run tests/unit/conversation-thread.test.tsx`

- [ ] **Step 6: Commit**

```bash
git add src/components/conversations/message-composer.tsx src/components/conversations/conversation-thread.tsx tests/unit/conversation-thread.test.tsx
git commit -m "feat: ConversationThread + MessageComposer (envio, registrar recebida, dedup)"
```

---

## Task 11: `<ConversationSidePanel>`

**Files:**
- Create: `src/components/conversations/conversation-side-panel.tsx`
- Create: `tests/unit/conversation-side-panel.test.tsx`

**Interfaces:**
- Consumes: `assignConversation`, `setConversationStatus` actions (Task 4).
- Produces:
  - `type SidePanelData = { conversationId: string; status: 'open' | 'closed'; assigneeId: string | null; subject: { type: 'lead' | 'contact'; id: string; name: string; email: string | null; phone: string | null }; tags: { id: string; name: string; color: string }[]; deals: { id: string; title: string; stageName: string }[]; openTasks: { id: string; title: string }[]; owners: { id: string; name: string }[] }`
  - `<ConversationSidePanel data={SidePanelData} />` (Client) — mostra dados do sujeito, tags, seletor de responsável (chama `assignConversation`, `router.refresh()`), botão arquivar/reabrir (`setConversationStatus`), lista de negócios (link `/deals/{id}`), tarefas abertas, e link "Abrir contato/lead" (`/contacts/{id}` ou `/leads/{id}`).

- [ ] **Step 1: Teste**

Criar `tests/unit/conversation-side-panel.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConversationSidePanel } from '@/components/conversations/conversation-side-panel'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))
const assignConversation = vi.fn().mockResolvedValue({ ok: true, data: {} })
const setConversationStatus = vi.fn().mockResolvedValue({ ok: true, data: {} })
vi.mock('@/server/conversations.actions', () => ({
  assignConversation: (...a: unknown[]) => assignConversation(...a),
  setConversationStatus: (...a: unknown[]) => setConversationStatus(...a),
}))

const data = {
  conversationId: 'c1', status: 'open' as const, assigneeId: null,
  subject: { type: 'contact' as const, id: 'ct1', name: 'João Silva', email: 'joao@x.com', phone: '11999' },
  tags: [{ id: 't1', name: 'VIP', color: '#f00' }],
  deals: [{ id: 'd1', title: 'Plano anual', stageName: 'Proposta enviada' }],
  openTasks: [{ id: 'k1', title: 'Ligar amanhã' }],
  owners: [{ id: 'u1', name: 'Vinicius' }, { id: 'u2', name: 'Ana' }],
}

beforeEach(() => vi.clearAllMocks())

describe('ConversationSidePanel', () => {
  it('mostra dados do contato, negócios e tarefas', () => {
    render(<ConversationSidePanel data={data} />)
    expect(screen.getByText('João Silva')).toBeInTheDocument()
    expect(screen.getByText('Plano anual')).toBeInTheDocument()
    expect(screen.getByText('Ligar amanhã')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /abrir contato/i })).toHaveAttribute('href', '/contacts/ct1')
  })

  it('trocar o responsável chama assignConversation', async () => {
    render(<ConversationSidePanel data={data} />)
    await userEvent.selectOptions(screen.getByLabelText('Responsável'), 'u2')
    expect(assignConversation).toHaveBeenCalledWith('c1', 'u2')
  })

  it('arquivar chama setConversationStatus com "closed"', async () => {
    render(<ConversationSidePanel data={data} />)
    await userEvent.click(screen.getByRole('button', { name: /arquivar/i }))
    expect(setConversationStatus).toHaveBeenCalledWith('c1', 'closed')
  })
})
```

- [ ] **Step 2: Rodar (falha)** — `npx vitest run tests/unit/conversation-side-panel.test.tsx`

- [ ] **Step 3: Implementar**

Criar `src/components/conversations/conversation-side-panel.tsx`:

```tsx
'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { assignConversation, setConversationStatus } from '@/server/conversations.actions'

export type SidePanelData = {
  conversationId: string
  status: 'open' | 'closed'
  assigneeId: string | null
  subject: { type: 'lead' | 'contact'; id: string; name: string; email: string | null; phone: string | null }
  tags: { id: string; name: string; color: string }[]
  deals: { id: string; title: string; stageName: string }[]
  openTasks: { id: string; title: string }[]
  owners: { id: string; name: string }[]
}

export function ConversationSidePanel({ data }: { data: SidePanelData }) {
  const router = useRouter()
  const subjectHref = data.subject.type === 'contact' ? `/contacts/${data.subject.id}` : `/leads/${data.subject.id}`

  return (
    <aside className="w-72 shrink-0 space-y-4 overflow-y-auto border-l border-gray-200 p-4 text-sm">
      <div>
        <h2 className="font-semibold text-gray-900">{data.subject.name}</h2>
        <p className="text-xs text-gray-500">{data.subject.email ?? '—'} · {data.subject.phone ?? '—'}</p>
        <Link href={subjectHref} className="text-xs text-accent hover:underline">
          Abrir {data.subject.type === 'contact' ? 'contato' : 'lead'}
        </Link>
      </div>

      <div>
        <label htmlFor="sp-assignee" className="block text-xs text-gray-500">Responsável</label>
        <select
          id="sp-assignee" defaultValue={data.assigneeId ?? ''}
          onChange={async (e) => {
            const result = await assignConversation(data.conversationId, e.target.value || null)
            if (result.ok) router.refresh()
          }}
          className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
        >
          <option value="">Sem responsável</option>
          {data.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </div>

      {data.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {data.tags.map((t) => (
            <span key={t.id} className="rounded-full px-2 py-0.5 text-xs" style={{ backgroundColor: `${t.color}22`, color: t.color }}>
              {t.name}
            </span>
          ))}
        </div>
      )}

      <div>
        <h3 className="mb-1 text-xs font-semibold text-gray-700">Negócios</h3>
        {data.deals.length === 0 ? (
          <p className="text-xs text-gray-400">Nenhum negócio.</p>
        ) : (
          <ul className="space-y-1">
            {data.deals.map((d) => (
              <li key={d.id} className="text-xs">
                <Link href={`/deals/${d.id}`} className="text-gray-800 hover:underline">{d.title}</Link>
                <span className="ml-1 text-gray-400">{d.stageName}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-1 text-xs font-semibold text-gray-700">Tarefas abertas</h3>
        {data.openTasks.length === 0 ? (
          <p className="text-xs text-gray-400">Nenhuma tarefa aberta.</p>
        ) : (
          <ul className="space-y-1">
            {data.openTasks.map((k) => <li key={k.id} className="text-xs text-gray-800">{k.title}</li>)}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={async () => {
          const next = data.status === 'open' ? 'closed' : 'open'
          const result = await setConversationStatus(data.conversationId, next)
          if (result.ok) router.refresh()
        }}
        className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-xs text-gray-700 hover:bg-gray-50"
      >
        {data.status === 'open' ? 'Arquivar conversa' : 'Reabrir conversa'}
      </button>
    </aside>
  )
}
```

- [ ] **Step 4: Rodar (passa)** — `npx vitest run tests/unit/conversation-side-panel.test.tsx`

- [ ] **Step 5: Commit**

```bash
git add src/components/conversations/conversation-side-panel.tsx tests/unit/conversation-side-panel.test.tsx
git commit -m "feat: ConversationSidePanel (contexto do sujeito, responsavel, arquivar)"
```

---

## Task 12: Rota da thread — `conversations/[id]/page.tsx`

**Files:**
- Create: `src/app/(app)/conversations/[id]/page.tsx`
- Modify: `src/server/conversations.ts` — `getConversationThreadWithClient`

**Interfaces:**
- Consumes: tudo dos Tasks 10-11.
- Produces (em `conversations.ts`):
  - `getConversationThreadWithClient(supabase, conversationId: string): Promise<null | { conversation: ConversationRow; channel: ConversationChannel; messages: ThreadMessage[]; sidePanel: SidePanelData }>` — carrega a conversa (`maybeSingle`; `null` → `notFound()` na page); as mensagens (`order sent_at asc`, join `profiles(full_name, email)` para `authorName`); o sujeito (contato ou lead com `email, phone`); as tags do sujeito (`contact_tags(tags(*))` / `lead_tags(tags(*))`); os negócios (via `contact_id` se sujeito é contato — `deals(id, title, pipeline_stages(name))`; lista vazia se sujeito é lead); as tarefas abertas (`tasks` com o `contact_id`/`lead_id`, `status = 'pending'`); os `owners` (`memberships` + `profiles` da org).

- [ ] **Step 1: Implementar `getConversationThreadWithClient`**

Adicionar a `src/server/conversations.ts` (importa `ThreadMessage` de `@/components/conversations/conversation-thread` e `SidePanelData` de `@/components/conversations/conversation-side-panel`):

```ts
export async function getConversationThreadWithClient(
  supabase: SupabaseClient<Database>,
  conversationId: string,
) {
  const { data: conversation, error } = await supabase
    .from('conversations').select('*').eq('id', conversationId).maybeSingle()
  if (error) throw new Error('Não foi possível carregar a conversa.')
  if (!conversation) return null

  const organizationId = conversation.organization_id
  const isContact = conversation.contact_id !== null
  const subjectId = (conversation.contact_id ?? conversation.lead_id)!

  const [
    { data: messagesRaw },
    { data: subjectRow },
    { data: tagRows },
    { data: dealRows },
    { data: taskRows },
    { data: memberRows },
  ] = await Promise.all([
    supabase.from('messages')
      .select('id, direction, body, sent_at, profiles(full_name, email)')
      .eq('conversation_id', conversationId).order('sent_at', { ascending: true }),
    isContact
      ? supabase.from('contacts').select('id, name, email, phone, contact_tags(tags(id, name, color))').eq('id', subjectId).maybeSingle()
      : supabase.from('leads').select('id, name, email, phone, lead_tags(tags(id, name, color))').eq('id', subjectId).maybeSingle(),
    Promise.resolve({ data: null }), // tags vêm no subjectRow acima; placeholder p/ manter o shape
    isContact
      ? supabase.from('deals').select('id, title, pipeline_stages(name)').eq('contact_id', subjectId)
      : Promise.resolve({ data: [] as { id: string; title: string; pipeline_stages: { name: string } | null }[] }),
    supabase.from('tasks').select('id, title')
      .eq(isContact ? 'contact_id' : 'lead_id', subjectId).eq('status', 'pending'),
    supabase.from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId),
  ])

  const messages: ThreadMessage[] = (messagesRaw ?? []).map((m) => {
    const author = m.profiles as unknown as { full_name: string | null; email: string } | null
    return {
      id: m.id, direction: m.direction, body: m.body, sentAt: m.sent_at,
      authorName: author ? (author.full_name ?? author.email) : null,
    }
  })

  const subject = subjectRow as unknown as {
    id: string; name: string; email: string | null; phone: string | null
    contact_tags?: { tags: { id: string; name: string; color: string } }[]
    lead_tags?: { tags: { id: string; name: string; color: string } }[]
  }
  const tags = (subject.contact_tags ?? subject.lead_tags ?? []).map((t) => t.tags)

  const deals = (dealRows ?? []).map((d) => ({
    id: d.id, title: d.title,
    stageName: (d.pipeline_stages as unknown as { name: string } | null)?.name ?? '',
  }))

  const owners = (memberRows ?? []).map((m) => {
    const p = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: p.id, name: p.full_name ?? p.email }
  })

  const sidePanel: SidePanelData = {
    conversationId,
    status: conversation.status,
    assigneeId: conversation.assignee_id,
    subject: {
      type: isContact ? 'contact' : 'lead',
      id: subject.id, name: subject.name, email: subject.email, phone: subject.phone,
    },
    tags,
    deals,
    openTasks: (taskRows ?? []).map((t) => ({ id: t.id, title: t.title })),
    owners,
  }

  return {
    conversation,
    channel: conversation.channel as ConversationChannel,
    messages,
    sidePanel,
  }
}
```

> Simplifique o `Promise.all` se o placeholder de tags incomodar — separe em duas fases (`await` do subject primeiro, depois o resto). A regra: **tags do sujeito vêm do próprio `select` do contato/lead**, não de query separada.

- [ ] **Step 2: Implementar `page.tsx`**

Criar `src/app/(app)/conversations/[id]/page.tsx`:

```tsx
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getConversationThreadWithClient } from '@/server/conversations'
import { ConversationThread } from '@/components/conversations/conversation-thread'
import { ConversationSidePanel } from '@/components/conversations/conversation-side-panel'

export default async function ConversationThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const thread = await getConversationThreadWithClient(supabase, id)
  if (!thread) notFound()

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <ConversationThread
          conversationId={id}
          channel={thread.channel}
          initialMessages={thread.messages}
        />
      </div>
      <ConversationSidePanel data={thread.sidePanel} />
    </div>
  )
}
```

- [ ] **Step 3: Verificar tipos e build**

Run: `npx tsc --noEmit`
Expected: sem erros.
Run: `npm run build`
Expected: build passa; `/conversations/[id]` aparece na lista de rotas.

- [ ] **Step 4: Fumaça manual (opcional mas recomendado)**

`npm run dev`, criar uma conversa pela UI, mandar uma mensagem, registrar uma recebida, trocar responsável, arquivar. Conferir que a coluna esquerda atualiza o preview após enviar.

- [ ] **Step 5: Commit**

```bash
git add src/app/(app)/conversations/[id]/page.tsx src/server/conversations.ts
git commit -m "feat: rota da thread de conversa com painel de contexto"
```

---

## Task 13: Timeline 360° mescla mensagens

**Files:**
- Modify: `src/components/timeline/timeline.tsx`
- Modify: `tests/unit/timeline.test.tsx`
- Modify: `src/app/(app)/contacts/[id]/page.tsx` + `contact-detail-client.tsx`
- Modify: `src/app/(app)/leads/[id]/page.tsx` + `lead-detail-client.tsx`
- Modify: `src/app/(app)/deals/[id]/page.tsx` + `deal-detail-client.tsx`
- Create: `src/server/conversation-timeline.ts` — `listTimelineMessagesWithClient`
- Create: `tests/integration/conversation-timeline.test.ts`

**Interfaces:**
- Produces:
  - `type TimelineMessageItem = { id: string; direction: 'inbound' | 'outbound'; channel: ConversationChannel; body: string; sent_at: string }` (exportado de `src/components/timeline/timeline.tsx`)
  - `<Timeline>` ganha prop **opcional** `messages?: TimelineMessageItem[]` (default `[]`), mesclada no array `merged` como `{ kind: 'message', timestamp: sent_at, pinned: false, data }`, ordenada junto (mesma regra: pinned primeiro, depois timestamp desc). Render de um item message: `{seta} {CHANNEL_LABELS[channel]}: "{body}"` com `seta` = `←` (inbound) / `→` (outbound).
  - `listTimelineMessagesWithClient(supabase, subject: { type: 'contact' | 'lead' | 'deal'; id: string }): Promise<TimelineMessageItem[]>` em `src/server/conversation-timeline.ts` — para `contact`/`lead`: `messages` via `conversations` com aquele `contact_id`/`lead_id`; para `deal`: carrega `deals.contact_id` e, se houver, busca por esse `contact_id` (senão `[]`). `order sent_at desc`, cap 50.

- [ ] **Step 1: Atualizar `tests/unit/timeline.test.tsx`**

Adicionar um `describe`:

```tsx
import { Timeline } from '@/components/timeline/timeline'

describe('Timeline — mensagens', () => {
  it('mescla mensagens na ordem cronológica com seta de direção e canal', () => {
    const messages = [
      { id: 'msg1', direction: 'inbound' as const, channel: 'whatsapp' as const, body: 'Recebi', sent_at: '2026-08-02T12:00:00Z' },
      { id: 'msg2', direction: 'outbound' as const, channel: 'whatsapp' as const, body: 'Enviado', sent_at: '2026-08-04T12:00:00Z' },
    ]
    render(
      <Timeline
        activityLog={[{ id: 'a1', event_type: 'created', payload: {}, created_at: '2026-08-01T10:00:00Z' }]}
        notes={[]} messages={messages}
        onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()}
      />,
    )
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('WhatsApp')
    expect(items[0]).toHaveTextContent('Enviado')
    expect(items[1]).toHaveTextContent('Recebi')
    expect(items[2]).toHaveTextContent('Registro criado')
  })

  it('sem a prop messages, funciona como antes', () => {
    render(<Timeline activityLog={[]} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByLabelText('Nova nota')).toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Rodar (falha)** — `npx vitest run tests/unit/timeline.test.tsx`

- [ ] **Step 3: Modificar `src/components/timeline/timeline.tsx`**

Adicionar o tipo + prop + merge. No topo:

```tsx
import { CHANNEL_LABELS, type ConversationChannel } from '@/lib/conversations'

export type TimelineMessageItem = {
  id: string
  direction: 'inbound' | 'outbound'
  channel: ConversationChannel
  body: string
  sent_at: string
}
```

Na assinatura do componente, adicionar `messages = []` com tipo `messages?: TimelineMessageItem[]`.

No `merged`, adicionar a terceira fonte:

```tsx
const merged = [
  ...activityLog.map((a) => ({ kind: 'activity' as const, timestamp: a.created_at, pinned: false, data: a })),
  ...notes.map((n) => ({ kind: 'note' as const, timestamp: n.created_at, pinned: n.pinned, data: n })),
  ...messages.map((m) => ({ kind: 'message' as const, timestamp: m.sent_at, pinned: false, data: m })),
].sort((a, b) => {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
  return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
})
```

No render do `<li>`, adicionar o ramo:

```tsx
{item.kind === 'activity' ? (
  <p className="text-gray-600">{describeActivity(item.data)}</p>
) : item.kind === 'message' ? (
  <p className="text-gray-600">
    {item.data.direction === 'outbound' ? '→' : '←'} {CHANNEL_LABELS[item.data.channel]}: “{item.data.body}”
  </p>
) : (
  /* ...ramo da nota, inalterado... */
)}
```

Ajustar a `key` do `<li>` se necessário: `key={`${item.kind}-${item.data.id}`}` já cobre.

- [ ] **Step 4: Rodar (passa)** — `npx vitest run tests/unit/timeline.test.tsx`

- [ ] **Step 5: `listTimelineMessagesWithClient`**

Criar `src/server/conversation-timeline.ts`:

```ts
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { TimelineMessageItem } from '@/components/timeline/timeline'
import type { ConversationChannel } from '@/lib/conversations'

export async function listTimelineMessagesWithClient(
  supabase: SupabaseClient<Database>,
  subject: { type: 'contact' | 'lead' | 'deal'; id: string },
): Promise<TimelineMessageItem[]> {
  let contactId: string | null = null
  let leadId: string | null = null

  if (subject.type === 'contact') contactId = subject.id
  else if (subject.type === 'lead') leadId = subject.id
  else {
    const { data: deal } = await supabase.from('deals').select('contact_id').eq('id', subject.id).maybeSingle()
    contactId = deal?.contact_id ?? null
    if (!contactId) return []
  }

  const column = contactId ? 'contact_id' : 'lead_id'
  const value = contactId ?? leadId!

  const { data, error } = await supabase
    .from('messages')
    .select('id, direction, body, sent_at, conversations!inner(channel, contact_id, lead_id)')
    .eq(`conversations.${column}`, value)
    .order('sent_at', { ascending: false })
    .limit(50)
  if (error) throw new Error('Não foi possível carregar as mensagens da timeline.')

  return (data ?? []).map((m) => ({
    id: m.id,
    direction: m.direction,
    channel: (m.conversations as unknown as { channel: ConversationChannel }).channel,
    body: m.body,
    sent_at: m.sent_at,
  }))
}
```

> Se o filtro `.eq('conversations.contact_id', value)` com `!inner` não funcionar no PostgREST desta versão, faça em dois passos: primeiro `conversations` `select('id, channel')` filtrando por `contact_id`/`lead_id`, depois `messages` `.in('conversation_id', convIds)` e junte o `channel` por `conversation_id` em memória. Teste do Step 7 valida o resultado independentemente da técnica.

- [ ] **Step 6: Ligar nas três páginas de detalhe**

Para cada uma (`contacts/[id]`, `leads/[id]`, `deals/[id]`):
- na `page.tsx`, adicionar: `const timelineMessages = await listTimelineMessagesWithClient(supabase, { type: 'contact' /* ou 'lead' / 'deal' */, id })` e passar `timelineMessages={timelineMessages}` ao `*DetailClient`.
- no `*-detail-client.tsx`, adicionar a prop `timelineMessages: TimelineMessageItem[]` (importar o tipo de `@/components/timeline/timeline`) e repassar `<Timeline ... messages={timelineMessages} />`.

Exemplo para `contacts/[id]/page.tsx` (adicionar após as outras queries):

```tsx
import { listTimelineMessagesWithClient } from '@/server/conversation-timeline'
// ...
const timelineMessages = await listTimelineMessagesWithClient(supabase, { type: 'contact', id })
// ...
<ContactDetailClient /* ...props existentes... */ timelineMessages={timelineMessages} />
```

E em `contact-detail-client.tsx`:

```tsx
import type { TimelineMessageItem } from '@/components/timeline/timeline'
// na assinatura de props:
timelineMessages: TimelineMessageItem[]
// no JSX:
<Timeline
  activityLog={activityLog}
  notes={notes}
  messages={timelineMessages}
  onAddNote={/* ... */}
  onDeleteNote={/* ... */}
  onTogglePin={/* ... */}
/>
```

- [ ] **Step 7: Teste de integração da timeline**

Criar `tests/integration/conversation-timeline.test.ts` (helpers do Task 1):

```ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createConversationWithClient, sendMessageWithClient } from '@/server/conversations'
import { listTimelineMessagesWithClient } from '@/server/conversation-timeline'

// ... helpers ...

describe('timeline mescla mensagens da conversa', () => {
  it('mensagem de um contato aparece na timeline do contato e do negócio ligado a ele', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`tl-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tl-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'TL', org_slug: `tl-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato TL' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, pipeline_id: pipeline!.id, stage_id: stage!.id, title: 'Negócio TL', contact_id: contact!.id,
    }).select().single()

    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })
    await sendMessageWithClient(client as never, conv.id, user.id, 'Mensagem de teste da timeline')

    const contactTimeline = await listTimelineMessagesWithClient(client as never, { type: 'contact', id: contact!.id })
    expect(contactTimeline.map((m) => m.body)).toContain('Mensagem de teste da timeline')

    const dealTimeline = await listTimelineMessagesWithClient(client as never, { type: 'deal', id: deal!.id })
    expect(dealTimeline.map((m) => m.body)).toContain('Mensagem de teste da timeline')
  })

  it('não vaza mensagem para contato de outra organização', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`tl2-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tl2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await client.rpc('create_organization', { org_name: 'TLA', org_slug: `tla-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'TLB', org_slug: `tlb-${suffix}` })
    const { data: cA } = await client.from('contacts').insert({ organization_id: (orgA as { id: string }).id, name: 'CA' }).select().single()
    const { data: cB } = await client.from('contacts').insert({ organization_id: (orgB as { id: string }).id, name: 'CB' }).select().single()
    const conv = await createConversationWithClient(client as never, (orgA as { id: string }).id, {
      subjectType: 'contact', subjectId: cA!.id, channel: 'whatsapp',
    })
    await sendMessageWithClient(client as never, conv.id, user.id, 'segredo da org A')

    const timelineB = await listTimelineMessagesWithClient(client as never, { type: 'contact', id: cB!.id })
    expect(timelineB).toEqual([])
  })
})
```

- [ ] **Step 8: Rodar + build**

Run: `npx vitest run tests/integration/conversation-timeline.test.ts tests/unit/timeline.test.tsx`
Expected: PASS.
Run: `npx tsc --noEmit` — sem erros.

- [ ] **Step 9: Commit**

```bash
git add src/components/timeline/timeline.tsx src/server/conversation-timeline.ts tests/unit/timeline.test.tsx tests/integration/conversation-timeline.test.ts "src/app/(app)/contacts/[id]/" "src/app/(app)/leads/[id]/" "src/app/(app)/deals/[id]/"
git commit -m "feat: timeline 360 mescla mensagens de conversa (contato/lead/negocio)"
```

---

## Task 14: Seed de demonstração

**Files:**
- Modify: `src/server/seed.ts`
- Modify: `tests/integration/seed.test.ts` (só se afirmar contagens)

**Interfaces:**
- Consumes: `runSeed` já existente.
- Produces: o seed passa a criar, quando `created === true`: 3 contatos demo + 2 leads demo (ligados à org e a um `owner_id` de um dos `DEMO_USERS`), e 4 conversas (`whatsapp`, `email`, `instagram_dm`, `whatsapp`) com 4–8 mensagens cada, alternando `direction`, `sent_at` escalonado nos últimos 6 dias, terminando 2 delas com uma mensagem `inbound` (deixa `unread_count > 0` via trigger).

- [ ] **Step 1: Implementar no `runSeed`**

Após a criação do pipeline/stages (antes do `return { ... created: true }`), adicionar. Capture os `user.id` num map ao criar os `DEMO_USERS` (hoje o loop descarta o id — guarde `const userIdsByEmail: Record<string, string> = {}` e preencha).

```ts
// dentro do loop de DEMO_USERS, após criar a membership:
userIdsByEmail[demoUser.email] = createdUser.user.id

// após pipeline + stages:
const juliana = userIdsByEmail['juliana.alves@steelfit.demo']
const thiago = userIdsByEmail['thiago.lima@steelfit.demo']

const { data: contacts } = await admin.from('contacts').insert([
  { organization_id: organization.id, name: 'Marina Prado', email: 'marina.prado@exemplo.com', phone: '+55 41 99888-1020', owner_id: juliana },
  { organization_id: organization.id, name: 'Eduardo Nunes', email: 'eduardo.nunes@exemplo.com', phone: '+55 41 99777-3040', owner_id: juliana },
  { organization_id: organization.id, name: 'Patrícia Gomes', email: 'patricia.gomes@exemplo.com', phone: '+55 41 99666-5060', owner_id: thiago },
]).select()

const { data: leads } = await admin.from('leads').insert([
  { organization_id: organization.id, name: 'Rodrigo Castro', email: 'rodrigo.castro@exemplo.com', phone: '+55 41 99555-7080', owner_id: thiago },
  { organization_id: organization.id, name: 'Aline Ferreira', email: 'aline.ferreira@exemplo.com', phone: '+55 41 99444-9010', owner_id: juliana },
]).select()

const dayMs = 86_400_000
const now = Date.now()
type SeedConv = {
  subject: { contact_id: string } | { lead_id: string }
  channel: Database['public']['Enums']['conversation_channel']
  assignee_id: string
  messages: { direction: Database['public']['Enums']['message_direction']; body: string; author_id: string | null; daysAgo: number }[]
}

const plan: SeedConv[] = [
  {
    subject: { contact_id: contacts![0].id }, channel: 'whatsapp', assignee_id: juliana,
    messages: [
      { direction: 'outbound', body: 'Oi Marina! Aqui é a Juliana da Steel Fit. Tudo bem?', author_id: juliana, daysAgo: 6 },
      { direction: 'inbound', body: 'Oi Juliana! Tudo e você? Queria saber dos planos.', author_id: null, daysAgo: 6 },
      { direction: 'outbound', body: 'Temos o trimestral e o anual. Te mando os valores?', author_id: juliana, daysAgo: 5 },
      { direction: 'inbound', body: 'Pode mandar!', author_id: null, daysAgo: 5 },
      { direction: 'outbound', body: 'Enviado por e-mail agora. Qualquer dúvida me chama.', author_id: juliana, daysAgo: 2 },
    ],
  },
  {
    subject: { contact_id: contacts![1].id }, channel: 'email', assignee_id: juliana,
    messages: [
      { direction: 'outbound', body: 'Eduardo, segue a proposta em anexo. Validade de 7 dias.', author_id: juliana, daysAgo: 4 },
      { direction: 'inbound', body: 'Recebido. Vou analisar com meu sócio e retorno.', author_id: null, daysAgo: 3 },
    ],
  },
  {
    subject: { contact_id: contacts![2].id }, channel: 'instagram_dm', assignee_id: thiago,
    messages: [
      { direction: 'inbound', body: 'Vi o post de vocês, ainda tem a promo de matrícula?', author_id: null, daysAgo: 2 },
      { direction: 'outbound', body: 'Tem sim! Vai até sexta. Quer que eu reserve pra você?', author_id: thiago, daysAgo: 2 },
      { direction: 'inbound', body: 'Quero!', author_id: null, daysAgo: 1 },
    ],
  },
  {
    subject: { lead_id: leads![0].id }, channel: 'whatsapp', assignee_id: thiago,
    messages: [
      { direction: 'outbound', body: 'Rodrigo, tudo certo? Você preencheu o formulário no site.', author_id: thiago, daysAgo: 3 },
      { direction: 'inbound', body: 'Isso! Queria treinar de manhã, vocês abrem cedo?', author_id: null, daysAgo: 3 },
      { direction: 'outbound', body: 'Abrimos 6h todos os dias úteis.', author_id: thiago, daysAgo: 3 },
      { direction: 'inbound', body: 'Perfeito, vou passar aí amanhã pra conhecer.', author_id: null, daysAgo: 1 },
    ],
  },
]

for (const conv of plan) {
  const { data: created } = await admin.from('conversations').insert({
    organization_id: organization.id,
    ...conv.subject,
    channel: conv.channel,
    assignee_id: conv.assignee_id,
  }).select().single()

  for (const m of conv.messages) {
    await admin.from('messages').insert({
      organization_id: organization.id,
      conversation_id: created!.id,
      direction: m.direction,
      body: m.body,
      author_id: m.author_id,
      sent_at: new Date(now - m.daysAgo * dayMs).toISOString(),
    })
  }
}
```

> As mensagens são inseridas em ordem — a última de cada plano define `last_message_preview`. Nos planos 3 e 4 a última é `inbound`, então essas duas conversas ficam com `unread_count >= 1`. Inserir uma por uma (não em lote) para o trigger `sync_conversation_on_message` rodar por linha e o `unread_count` acumular certo.

- [ ] **Step 2: Rodar o seed contra a nuvem**

> Só funciona limpo num projeto onde a org demo ainda não existe. Se já existir, o seed retorna cedo (`created: false`) e não roda o bloco novo — aceitável. Para testar de verdade, use um slug temporário ou um projeto de teste.

Run: `npm run seed`
Expected: sem erro; log "Organização de demonstração criada" ou "já existia".

- [ ] **Step 3: Ajustar `tests/integration/seed.test.ts`**

Ler o arquivo. Se ele só verifica org/usuários/pipeline, **nenhuma mudança**. Se afirmar "seed não cria contatos" ou conta linhas, atualizar para o novo comportamento.

- [ ] **Step 4: Rodar**

Run: `npx vitest run tests/integration/seed.test.ts`
Expected: PASS (ou o mesmo estado pré-existente documentado no README — org demo já existe por acúmulo na nuvem).

- [ ] **Step 5: Commit**

```bash
git add src/server/seed.ts tests/integration/seed.test.ts
git commit -m "feat: seed cria contatos/leads demo + conversas com historico"
```

---

## Task 15: Verificação final da fase

**Files:** nenhum novo — só verificação e, se necessário, correções pontuais.

- [ ] **Step 1: `tsc` limpo**

Run: `npx tsc --noEmit`
Expected: zero erros. Corrigir o que aparecer.

- [ ] **Step 2: Build limpo**

Run: `npm run build`
Expected: build passa; rotas `/conversations` e `/conversations/[id]` listadas.

- [ ] **Step 3: Lint**

Run: `npm run lint`
Expected: sem erros novos nos arquivos da fase.

- [ ] **Step 4: Testes da fase**

Run:
```
npx vitest run tests/unit/conversations-lib.test.ts tests/unit/dates-relative.test.ts tests/unit/conversation-list.test.tsx tests/unit/conversation-list-item.test.tsx tests/unit/new-conversation-dialog.test.tsx tests/unit/conversation-thread.test.tsx tests/unit/conversation-side-panel.test.tsx tests/unit/timeline.test.tsx tests/unit/placeholder-pages.test.tsx tests/integration/conversations-schema.test.ts tests/integration/messages-schema.test.ts tests/integration/conversations-lifecycle.test.ts tests/integration/conversations-messages.test.ts tests/integration/conversation-timeline.test.ts
```
Expected: todos PASS. (Se algum teste de integração bater `AuthApiError: Request rate limit reached`, é o padrão de infra já documentado desde a Fase 3 — rode o arquivo isolado de novo para confirmar que passa sozinho.)

- [ ] **Step 5: Suíte completa**

Run: `npm run test`
Expected: só as falhas pré-existentes já documentadas (`invitations.test.ts` domínio `@teste.local`, `seed.test.ts` org demo já existe, e rate-limit transitório de auth). Nenhuma regressão em arquivo que a fase não tocou.

- [ ] **Step 6: Atualizar o README**

Adicionar em `README.md`, na seção "Seed de demonstração", que o seed agora também cria contatos, leads e conversas de exemplo.

- [ ] **Step 7: Commit final**

```bash
git add README.md
git commit -m "docs: README cita conversas no seed; fecha Fase 5"
```

- [ ] **Step 8: Atualizar a memória de status da fase**

Criar/atualizar `project_fase5_conversas_status.md` na pasta de memória (decisões fechadas, achados reais da execução, débitos aceitos) e o ponteiro em `MEMORY.md`, além de marcar a Fase 5 como concluída em `project_easyfunnel_crm_roadmap.md`.

---

## Self-Review (preenchido)

**1. Cobertura da spec:**

| Requisito da spec | Task |
|---|---|
| Enums `conversation_channel`/`conversation_status`/`message_direction` | 1 |
| Tabela `conversations` + índices únicos parciais + CHECK um-sujeito | 1 |
| Trigger `validate_conversation_subject_ownership` | 1 |
| Tabela `messages` + RLS | 2 |
| Trigger `validate_message_conversation_ownership` | 2 |
| Trigger `sync_conversation_on_message` (unread/last_message) | 2 |
| `src/lib/conversations.ts` (labels, ícones, `defaultInboxFilter`, `filterConversations`, `totalUnread`) | 3 |
| `createConversation` (dedup + herda assignee) | 4 |
| `assignConversation`, `setConversationStatus` | 4 |
| `sendMessage` (retorna a mensagem), `logInboundMessage` (data no passado), `markConversationRead` | 5 |
| Tempo relativo respeitando TZ | 6 (`formatRelativeTime`) |
| `<ChannelBadge>`, `<ConversationListItem>` | 6 |
| `<ConversationList>` (filtro Minhas/Não atribuídas/Todas, total não-lidas) | 7 |
| `<NewConversationDialog>` (contato **ou** lead + canal) | 8 |
| `conversations/layout.tsx` + `page.tsx` (casca + estado vazio) | 9 |
| Escopo por papel (`defaultInboxFilter`) no default da inbox | 7 + 9 |
| `<MessageComposer>` (enviar + registrar recebida) | 10 |
| `<ConversationThread>` (dedup por id + `router.refresh()` + `markConversationRead` no mount) | 10 |
| `<ConversationSidePanel>` (contexto, assignee editável, arquivar/reabrir, link abrir contato/lead) | 11 |
| `conversations/[id]/page.tsx` | 12 |
| Timeline mescla `messages` sem escrever em `activity_log` (contato/lead/negócio) | 13 |
| Negócio sem contato → sem mensagens na timeline | 13 (`listTimelineMessagesWithClient` retorna `[]`) |
| Seed com conversas realistas | 14 |
| Testes cross-org (2 usuários, 2 orgs reais) | 1, 2, 4, 5, 13 |
| Teste de regra de papel (`vendedor` só as dele, `gestor` todas) | 7 |
| `timeline.test.tsx` continua válido | 13 (prop opcional, caso "sem messages") |
| Build + `tsc` limpos | 15 |
| Nota de fuso (Server Components) | Global Constraints + 6 |

**Desvios registrados durante o plano** (a spec assumiu, o código real diverge):
- **Command palette:** a spec (Task original) cogitava "Nova conversa" no command palette com `?new=1`. Removido no Task 9 — `command-palette.tsx` já lista "Conversas" na navegação, e o `?new=1` não funciona bem com layout sem `searchParams`. Criar conversa é só pelo botão na lista. `command-palette.tsx` e seu teste ficam intocados.
- **Seed sem contatos/leads:** a spec disse "contatos/leads já existentes"; o `seed.ts` real só cria org + usuários + pipeline. Task 14 passa a criar 3 contatos + 2 leads demo além das conversas.
- **`activeId` no layout:** layouts não recebem `params` nesta versão do Next; Task 9 resolve marcando a linha ativa via `usePathname()` dentro de `<ConversationList>`, não por prop.

**2. Placeholders:** nenhum "TBD"/"TODO". As duas notas de "simplificação aprovada (use esta)" no Task 9 dão a versão final do código logo em seguida — não são pendências.

**3. Consistência de tipos:**
- `createConversationWithClient(supabase, organizationId, { subjectType, subjectId, channel })` — mesma assinatura no Task 4 (define), 4/5/9/12/13 (consomem) e nos testes.
- `sendMessageWithClient(supabase, conversationId, authorId, body)` — Task 5 define, Task 10 (via action `sendMessage(conversationId, body)`) e testes 5/13 consomem.
- `ThreadMessage` (Task 10) vs `TimelineMessageItem` (Task 13) — tipos distintos de propósito: `ThreadMessage` tem `authorName`/`sentAt` (camelCase, thread); `TimelineMessageItem` tem `sent_at`/`channel` (snake, timeline). Sem colisão.
- `ConversationListEntry` (Task 7) = `ConversationListItemData` + `assigneeId` + `createdAt` — usado em 7, 9. `listConversationsForInboxWithClient` (Task 9) retorna exatamente esse shape.
- `SidePanelData` (Task 11) — produzido por `getConversationThreadWithClient` (Task 12), consumido por `<ConversationSidePanel>` (Task 11). `status: 'open' | 'closed'` bate com `ConversationStatus`.
- `CHANNEL_LABELS`/`CHANNEL_ICONS`/`CHANNEL_ORDER` — definidos no Task 3, consumidos em 6, 8, 13.

---

## Execution Handoff

Ver mensagem de handoff após salvar.
