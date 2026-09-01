# Fase 5 (Conversas) — Design

**Status:** aprovado para virar plano de implementação.
**Precede:** `docs/superpowers/plans/2026-08-31-fase5-conversas.md` (a ser criado pela skill writing-plans).
**Fonte:** PROMPT_MESTRE seção 20 ("Conversas"), com apoio das seções 11 (timeline 360° do
contato/lead — "mensagens" como item), 15 (detalhe do negócio — "conversas" como item), 39
(visibilidade de registros por papel), 63 (dados de demonstração) e 65 ("não criar telas isoladas").

## Objetivo

Substituir a página placeholder (`src/app/(app)/conversations/page.tsx`) por uma central de
conversas real: inbox de três colunas (lista de conversas / thread de mensagens / painel de
contexto do contato ou lead), com composer que "envia" mensagens (sem entrega externa real) e
modelo de dados preparado para adaptadores de canal externos no futuro.

## O nó da fase

**Não existe nenhuma integração externa** (WhatsApp, e-mail, telefonia, redes sociais). As decisões
abaixo definem o que "conversa" e "mensagem" significam sem esses adaptadores; a estrutura fica
pronta para plugá-los depois sem redesenhar o modelo.

## Decisões fechadas no brainstorming

1. **Mensagem = composer real com envio simulado.** A thread tem campo de resposta que grava a
   mensagem como enviada (`direction = 'outbound'`), sem entrega real. Mensagens recebidas
   (`inbound`) entram por registro manual ("registrar recebida", com data opcional no passado) ou
   via seed. É o comportamento final do produto, só sem o adaptador de canal plugado.
2. **Tabelas novas de primeira classe + timeline mescla `messages`, sem escrever em `activity_log`.**
   `conversations` e `messages` são entidades novas. A timeline 360° do contato, do lead e do
   negócio passa a **ler também de `messages`** e mesclar cronologicamente com o `activity_log` que
   já lê. `messages` é a única fonte de verdade da troca de mensagens — nada é duplicado em
   `activity_log` (que é para "alterações importantes": responsável, etapa, valor — não para cada
   linha de bate-papo). Mesmo princípio da Fase 4, que extraiu `describeActivity` justamente para
   não ter a mesma lógica em dois lugares.
3. **Identidade da conversa: uma por (sujeito + canal).** Abrir conversa com um contato no WhatsApp
   sempre cai na mesma thread; e-mail é outra thread. Índice único parcial garante isso no banco.
   Criada sob demanda ao mandar a 1ª mensagem ou pelo botão "Nova conversa".
4. **Sujeito polimórfico: lead OU contato.** Segue o padrão já usado em `activities` — colunas
   `lead_id` e `contact_id` nuláveis, exatamente uma preenchida (`CHECK num_nonnulls = 1`), com
   trigger de validação de posse por organização. Não usa `subject_type`/`subject_id`. Vendedor
   consegue registrar troca de mensagens com um lead antes de convertê-lo.
5. **Canais nesta fase** (enum `conversation_channel`): `whatsapp`, `email`, `sms`, `phone`,
   `instagram_dm`, `facebook_messenger`, `site_chat`. É só um enum — o custo de listar sete em vez
   de dois é zero, e evita uma migration de `alter type` quando o próximo adaptador chegar.
5b. **Canal `phone` ≠ atividade `call`.** Uma conversa no canal `phone` é o resumo textual da
   ligação registrado na thread ("liguei, cliente pediu prazo"); uma `activities` do tipo `call` é o
   registro de atividade comercial na timeline. São conceitos distintos e coexistem sem
   sincronização nesta fase — não há dedup nem conversão de um no outro.

6. **Escopo da inbox por papel + filtro manual.** `admin`/`gestor`/`visualizador` abrem em "Todas as
   conversas" da organização; `vendedor`/`sdr` abrem em "Minhas". Todos têm um seletor no topo
   (Minhas / Não atribuídas / Todas). "Minha" = conversa com `assignee_id` = eu. Mesmo modelo de
   visibilidade por papel da Fase 4 (papel vem de `memberships.role`).
7. **Atribuição: manual + herda do contato/lead.** A conversa nasce com `assignee_id` = `owner_id`
   do sujeito (se houver); trocável a qualquer momento no painel lateral; pode ficar sem atribuição
   (bucket "Não atribuídas").
8. **Roteamento: rotas aninhadas (A1).** `/conversations` é um layout com a coluna da lista;
   `/conversations/[id]` é a rota da thread. Cada thread tem link direto (útil vindo do negócio/
   timeline). Layout persiste entre navegações de `[id]`, então a coluna esquerda não desmonta.
9. **Envio: Server Action + append local com dedup (B1).** A action insere a mensagem e retorna a
   mensagem criada (`ActionResult<Message>`); o cliente faz merge dedup por `id` (servidor +
   apêndice local) e dispara `router.refresh()`. A thread não pisca (dedup) e a coluna esquerda
   atualiza preview/não-lidas. Sem realtime, sem otimismo especulativo.
10. **Não-lidas: contador global por conversa, não por usuário.** `conversations.unread_count`,
    incrementado por trigger em mensagem `inbound`, zerado ao abrir a conversa. Sem tabela de
    read-receipts por usuário nesta fase (a seção 20 pede só "não lidas", não recibo de leitura).
11. **Seed atualizado.** O seed passa a criar ~4–5 conversas realistas com histórico de mensagens.

## Não-objetivos (fora de escopo desta fase)

- Entrega / adaptadores de canal reais, webhooks de entrada (só a estrutura conceitual).
- Realtime / websockets / polling — mensagens novas aparecem ao navegar ou dar refresh (mesma
  postura da Fase 4, que descartou polling explicitamente).
- Read state por usuário / recibo de leitura (`unread_count` é global por conversa).
- Anexos, mídia, áudio, rich text — `messages.body` é texto puro.
- Typing indicators, reações, replies aninhados dentro de uma conversa.
- Bulk actions em conversas (arquivar/atribuir em massa).
- Mesclar as conversas do lead de origem na timeline do contato convertido — a timeline casa por
  sujeito direto (`contact_id = id` ou `lead_id = id`), não segue `converted_from_lead_id`.
- Notificações / sino (já descartado desde a Fase 3).
- Templates / respostas prontas e automações disparadas por mensagem — isso é Fase 6.
- Custom fields e composer de nota dentro do painel lateral (edição profunda fica na página de
  detalhe do contato/lead).

## Arquitetura

Segue exatamente o padrão das fases anteriores: Server Components carregam dados via RLS e passam
brutos para funções puras / componentes de apresentação; lógica de escrita em
`src/server/*.ts` (puro, testável) + `src/server/*.actions.ts` (`'use server'`, só as actions);
isolamento por RLS + triggers de validação de posse; retorno `ActionResult<T>`, nunca `throw`.

### Migration — enums

```sql
create type conversation_channel as enum
  ('whatsapp', 'email', 'sms', 'phone', 'instagram_dm', 'facebook_messenger', 'site_chat');
create type conversation_status as enum ('open', 'closed');
create type message_direction as enum ('inbound', 'outbound');
```

### Migration — `conversations`

```sql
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
```

RLS (padrão de tabela de negócio, sem RPC):

```sql
alter table conversations enable row level security;
create policy "conversations_select_org" on conversations
  for select using (organization_id in (select public.user_organization_ids()));
create policy "conversations_insert_org" on conversations
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "conversations_update_org" on conversations
  for update using (organization_id in (select public.user_organization_ids()));
create policy "conversations_delete_org" on conversations
  for delete using (organization_id in (select public.user_organization_ids()));
```

Trigger de posse do sujeito (molde de `validate_note_record_ownership` /
`validate_activity_ownership`): a RLS só garante que o `organization_id` fornecido pertence a uma
org do usuário — não que o `lead_id`/`contact_id` apontado é dessa mesma org. Sem esta checagem, um
membro da org A poderia criar uma conversa com `organization_id` da própria org mas `contact_id` de
outra org (se conhecesse o UUID).

```sql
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

### Migration — `messages`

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
```

RLS: as mesmas quatro políticas `_select_org` / `_insert_org` / `_update_org` / `_delete_org`.

Trigger de posse (molde de `fix_activity_source_task_ownership`): `conversation_id` tem de ser de
uma conversa da mesma `organization_id`.

```sql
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
```

Trigger de estado derivado na conversa-pai (molde dos triggers de sync task↔calendar_event já no
projeto — estado puramente derivado, exatamente o que trigger existe para fazer):

```sql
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

`markConversationRead` é um `update conversations set unread_count = 0` normal via RLS — não precisa
de RPC.

## Camada de servidor — `src/server/conversations.ts` + `conversations.actions.ts`

Funções puras `*WithClient(supabase, ...)` em `conversations.ts`; `conversations.actions.ts` com
`'use server'` no topo do arquivo, exportando só as actions async que resolvem o cliente e chamam
as puras. Todas retornam `ActionResult<T>`.

- `createConversationWithClient({ subjectType: 'lead' | 'contact', subjectId, channel })` — se já
  existe conversa para `(sujeito, canal)` na org, devolve ela (não cria duplicata; o índice único
  parcial é a rede de segurança, mas a função checa antes para devolver a existente sem erro).
  `assignee_id` na criação = `owner_id` do lead/contato. Devolve a conversa.
- `sendMessageWithClient({ conversationId, body })` — insere `direction = 'outbound'`,
  `author_id` = usuário atual, `sent_at = now()`. **Devolve a mensagem criada.**
- `logInboundMessageWithClient({ conversationId, body, sentAt })` — insere `direction = 'inbound'`,
  `author_id = null`, `sent_at` = a data informada (pode ser no passado). Devolve a mensagem.
- `assignConversationWithClient({ conversationId, assigneeId: string | null })`
- `setConversationStatusWithClient({ conversationId, status })` — `open` / `closed`.
- `markConversationReadWithClient({ conversationId })` — zera `unread_count`.

`sendMessage` / `logInboundMessage` validam `body` não-vazio antes de inserir (mensagem de erro em
português no `ActionResult`, já que a action não lança).

## Lógica pura — `src/lib/conversations.ts`

Testável sem Supabase (mesmo espírito de `src/lib/task-buckets.ts` / `src/lib/dates.ts`):

- `CHANNEL_LABELS: Record<Channel, string>` — "WhatsApp", "E-mail", "SMS", "Telefone",
  "Instagram", "Messenger", "Chat do site".
- `CHANNEL_ICONS: Record<Channel, LucideIcon>` e `CHANNEL_ORDER: Channel[]`.
- `defaultInboxFilter(role)`: `'admin' | 'gestor' | 'visualizador'` → `'all'`;
  `'vendedor' | 'sdr'` → `'mine'`.
- `filterConversations(list, { filter: 'mine' | 'unassigned' | 'all', currentUserId })` — aplica o
  bucket e ordena por `last_message_at` desc (conversas sem mensagem, `last_message_at` null, por
  último), depois `created_at` desc como desempate.
- `totalUnread(list)` — soma de `unread_count` das conversas visíveis no filtro atual.

Papel do usuário na org atual vem de `memberships.role` (mesmo padrão de
`src/app/(app)/settings/page.tsx` e da Fase 4).

## Rotas e componentes

- `src/app/(app)/conversations/layout.tsx` (Server) — carrega a lista de conversas (RLS já
  restringe à org) com join do sujeito (`contacts(id, name)` / `leads(id, name)`) e do
  `assignee`; carrega `currentUserId` e `role`. Renderiza `<ConversationList>` (Client: estado do
  filtro + navegação via `<Link>`) ao lado de `{children}`. Persiste entre navegações de `[id]`.
- `src/app/(app)/conversations/page.tsx` (Server) — estado vazio: "Selecione uma conversa" +
  botão "Nova conversa" (abre `<NewConversationDialog>`).
- `src/app/(app)/conversations/[id]/page.tsx` (Server) — carrega a conversa, as mensagens
  (`order sent_at asc`) e o contexto do sujeito para o painel lateral (dados, tags, negócios +
  etapa, tarefas abertas, notas). Zera as não-lidas via um `useEffect` no `<ConversationThread>`
  que chama a action `markConversationRead` uma vez ao montar e a cada troca de conversa (efeito
  colateral idempotente; se falhar, a badge só persiste até a próxima abertura). Renderiza
  `<ConversationThread>` + `<ConversationSidePanel>`.
- `src/components/conversations/`:
  - `conversation-list.tsx` (Client) — seletor de filtro (Minhas / Não atribuídas / Todas),
    itens, badge de total não-lidas, botão "Nova conversa".
  - `conversation-list-item.tsx` — avatar/inicial, nome, `<ChannelBadge>`, preview, tempo
    relativo, ponto de não-lida.
  - `conversation-thread.tsx` (Client) — bolhas por `direction`, agrupadas por dia; recebe as
    mensagens do servidor + mantém apêndice local; **merge dedup por `id`**; `router.refresh()`
    após envio bem-sucedido.
  - `message-composer.tsx` (Client) — textarea + enviar (outbound). Controle secundário
    "Registrar recebida" abre um popover com textarea + `datetime-local` → `logInboundMessage`.
  - `conversation-side-panel.tsx` — contexto do sujeito; `assignee` editável (`assignConversation`);
    ação de arquivar/reabrir (`setConversationStatus`); link "Abrir contato/lead".
  - `new-conversation-dialog.tsx` (Client) — combobox de contato **ou** lead + seletor de canal →
    `createConversation` → navega para a conversa (nova ou existente).
  - `channel-badge.tsx` — ícone + rótulo do canal a partir de `CHANNEL_LABELS`/`CHANNEL_ICONS`.

Tempo relativo ("ontem", "há 2h", "há 3 d"): helper em `src/lib/dates.ts` (ou reaproveitar o que
já existir). **Roda em Server Component** — respeita `process.env.TZ` fixado em `next.config.ts`
(lição da Fase 4: qualquer lógica de "hoje"/relativa fora do navegador depende dessa variável).

## Integração com a timeline 360°

`<Timeline>` (`src/components/timeline/timeline.tsx`) ganha a prop
`messages: TimelineMessageItem[]` (`{ id, direction, channel, body, sent_at }`), mesclada no array
`merged` como `kind: 'message'`, ordenada junto com atividades e notas por timestamp. Render:
`← WhatsApp: "preview…"` (inbound) / `→ WhatsApp: "preview…"` (outbound), com o mesmo estilo
compacto dos itens de atividade.

Nas páginas de detalhe, uma query nova cada:

- **contato** (`contacts/[id]/page.tsx`): `messages` via
  `conversations.contact_id = id` (join ou subquery), `order sent_at desc`, cap ~50.
- **negócio** (`deals/[id]/page.tsx`): via `conversations.contact_id = deal.contact_id`
  (negócio sem contato → sem mensagens). O `deal` já carrega `contacts(id, name)`.
- **lead** (`leads/[id]/page.tsx`): via `conversations.lead_id = id`.

Nenhuma escrita em `activity_log`; `tests/unit/timeline.test.tsx` continua válido (a prop nova é
opcional, default `[]`).

## Command palette

`src/components/layout/command-palette.tsx` ganha a ação "Nova conversa" (abre o mesmo dialog) e,
se ainda não tiver, "Ir para Conversas". Ajuste pequeno, alinhado à seção 34.

## Seed

`src/lib/seed` (onde estiver a lógica): +4–5 conversas cobrindo `whatsapp`, `email` e
`instagram_dm`, entre a equipe demo e contatos/leads já existentes, cada uma com 4–8 mensagens
alternando direção, `sent_at` escalonado nos últimos dias, uma ou duas com `unread_count > 0`
(garantido pelo trigger ao inserir `inbound` por último). Ajustar contagens em
`tests/integration/seed.test.ts` se ele afirmar totais.

## Testes

**Unit — `src/lib/conversations.ts`:**
- `filterConversations` para cada bucket (`mine` respeita `assignee_id`; `unassigned` = sem
  assignee; `all`), ordenação por `last_message_at` com nulls por último e desempate por
  `created_at`.
- `defaultInboxFilter` para os cinco papéis.
- `totalUnread`.

**Unit — timeline:**
- estende `tests/unit/timeline.test.tsx`: um `TimelineMessageItem` renderiza com a seta de direção
  correta e o rótulo do canal, e ordena corretamente entre uma atividade e uma nota.

**Integração — 2 usuários reais, 2 organizações reais, Supabase na nuvem real**
(`{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }` em cada
cliente, por causa da colisão de `localStorage` em jsdom):
- **cross-org leitura**: usuário de B (inclusive como `admin`) nunca lê `conversations` nem
  `messages` de A — nem via a inbox, nem via chamada direta ao PostgREST.
- **cross-org escrita**: `sendMessage` / `logInboundMessage` numa conversa de A a partir de um
  cliente de B falha; `assignConversation` de conversa de A a partir de B falha.
- **trigger de posse do sujeito**: criar conversa na org A com `contact_id`/`lead_id` da org B
  falha (`raise exception`).
- **trigger de posse da conversa**: inserir `message` com `organization_id` de A e
  `conversation_id` de B falha.
- **índice único parcial**: `createConversation` duas vezes para o mesmo `(contato, canal)` devolve
  a mesma linha (não cria segunda); idem para `(lead, canal)`; mas `(contato, whatsapp)` e
  `(contato, email)` coexistem.
- **trigger de não-lidas**: `logInboundMessage` incrementa `unread_count`; `sendMessage` (outbound)
  não incrementa; `markConversationRead` zera; `last_message_at`/`last_message_preview` refletem a
  última mensagem.
- **escopo por papel**: com dois membros na mesma org e conversas atribuídas a cada um, a inbox
  default de um `vendedor` (`filterConversations` + `defaultInboxFilter`) só traz as dele; a de um
  `gestor` traz todas.
- **timeline**: uma mensagem numa conversa de um contato aparece na query de timeline da página do
  contato; e na do negócio vinculado a esse contato; e não aparece em contato/negócio de outra org.

**Build:** `npm run build` e `tsc --noEmit` limpos ao final, como em todas as fases anteriores.

## Riscos e decisões já tomadas para eliminá-los

- **Coluna esquerda desatualizada após enviar mensagem** (o layout Server não re-renderiza sozinho
  na navegação entre `[id]`): mitigado pelo `router.refresh()` disparado após `sendMessage` `ok`,
  combinado com o merge dedup por `id` na thread (o refresh re-busca as mensagens do servidor sem
  duplicar as já apostas localmente).
- **`createConversation` corrida** (dois cliques rápidos criando duas conversas para o mesmo
  sujeito+canal): o índice único parcial no banco é a rede de segurança — a segunda inserção falha
  e a função trata devolvendo a linha existente.
- **`markConversationRead` como efeito colateral de abrir a rota**: é idempotente (zera um
  contador) e não bloqueia o render; se falhar, o pior caso é a badge de não-lida persistir até a
  próxima abertura. Sem tratamento de erro na UI.
- **Timeline do negócio depende de `deal.contact_id`**: negócio sem contato não mostra mensagens —
  aceito (não há sujeito para casar); o negócio provavelmente tem contato na prática.
- **`unread_count` global**: se dois vendedores compartilham a caixa "Todas", abrir a conversa zera
  a não-lida para os dois. Aceito — a seção 20 pede "não lidas", não estado por usuário, e o
  produto hoje não tem volume de inbox compartilhada que justifique a tabela de read-receipts.
