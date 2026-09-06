import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ConversationChannel, InboxFilter } from '@/lib/conversations'
import type { ConversationListEntry } from '@/components/conversations/conversation-list'
import type { ThreadMessage, SidePanelData, ConversationStatus } from '@/lib/conversation-types'
import { fetchAllRows } from '@/server/reports/pagination'

export type ConversationRow = Database['public']['Tables']['conversations']['Row']
export type MessageRow = Database['public']['Tables']['messages']['Row']

export async function createConversationWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: { subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel },
): Promise<ConversationRow> {
  const subjectColumn = input.subjectType === 'lead' ? 'lead_id' : 'contact_id'

  // A conversa é única por (organization_id, sujeito, channel) — índice parcial no banco. Esta
  // busca serve tanto para o pré-check (não recriar o que já existe) quanto para a recuperação
  // pós-corrida logo abaixo, então fica extraída para não duplicar a query.
  const findExisting = async () =>
    supabase
      .from('conversations')
      .select('*')
      .eq('organization_id', organizationId)
      .eq(subjectColumn, input.subjectId)
      .eq('channel', input.channel)
      .maybeSingle()

  const { data: existing, error: existingError } = await findExisting()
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
    } as never)
    .select()
    .single()
  if (error) {
    // Mitigação de corrida documentada na spec: se duas chamadas concorrentes de
    // createConversation disputam o mesmo (org, sujeito, channel), a segunda insert perde para
    // o índice único. Em vez de propagar o erro cru do Postgres, refazemos o lookup — se a linha
    // agora existe, foi a concorrente que a criou e devolvemos ela. Só falha de verdade se o
    // insert quebrou e mesmo assim não há linha existente.
    const { data: raced } = await findExisting()
    if (raced) return raced
    throw new Error('Não foi possível criar a conversa.')
  }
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

const INBOX_PAGE_SIZE = 30

export type InboxPage = {
  entries: ConversationListEntry[]
  nextCursor: string | null
  unreadTotal: number
}

// Cursor composto (last_message_at, created_at, id) em vez de só last_message_at.
//
// Por quê (nulo): last_message_at é nulo em conversa sem mensagem. Em Postgres `NULL < valor`
// avalia para NULL (falso) — então um `.lt('last_message_at', cursor)` simples excluiria
// PERMANENTEMENTE toda linha com last_message_at nulo assim que a paginação passasse da
// primeira página cheia, mesmo com `nullsFirst: false` corrigindo só a ordenação (achado
// Critical da revisão da Task 12 — a 8ª recorrência da classe de bug de nulo neste projeto,
// e a primeira que é de filtro de cursor, não de ordenação).
//
// Por quê (empate): `created_at` sozinho como desempate ainda não é único — rajada de
// webhook, importação em lote e timestamps com precisão de segundo produzem empates com
// facilidade tanto em `last_message_at` quanto em `created_at`. Um cursor de 2 níveis com
// comparação estrita (`<`) descarta silenciosamente qualquer linha empatada com o cursor que
// não tenha sido a primeira do grupo a sair (achado Critical da 2ª rodada de revisão — o
// Critical original não foi eliminado, só estreitado). `id` é a única coluna com garantia de
// unicidade, então entra como 3º nível de desempate, tanto na ordenação quanto no filtro.
//
// A correção ideal seria mover essa mesma lógica para o banco via coluna gerada
// `sort_key = coalesce(last_message_at, created_at)` (precedente:
// deal_stage_history.duration_seconds) — mas ela SOZINHA não bastaria: ainda precisaria do
// mesmo desempate por `id`, porque `sort_key` herda o mesmo problema de empate de
// `last_message_at`/`created_at`. Essa migration segue bloqueada nesta sessão (o classifier
// de auto-permissão nega tanto `apply_migration` via MCP quanto qualquer invocação do CLI
// `supabase` em Bash — não há prompt interativo para aprovar).
//
// Ordenação real: (last_message_at IS NULL) asc, last_message_at desc, created_at desc,
// id desc — não-nulos primeiro (do mais recente ao mais antigo, desempatando por
// created_at e depois por id), nulos por último (do criado mais recente ao mais antigo,
// desempatando por id). Comparando um cursor `c` nessa ordem tupla:
//   - se c.lastMessageAt não é nulo: as linhas "depois" de c são
//     (a) todas as nulas (vêm sempre depois de qualquer não-nula), OU
//     (b) não-nulas com last_message_at < c.lastMessageAt, OU
//     (c) not-nulas com last_message_at = c.lastMessageAt E created_at < c.createdAt, OU
//     (d) não-nulas com last_message_at = c.lastMessageAt E created_at = c.createdAt
//         E id < c.id.
//   - se c.lastMessageAt é nulo (o cursor já está na zona de nulos): as linhas "depois" de c
//     são só as nulas com created_at < c.createdAt OU (created_at = c.createdAt E id < c.id)
//     (não-nulas já foram todas devolvidas antes de entrar na zona de nulos).
type InboxCursor = { lastMessageAt: string | null; createdAt: string; id: string }

function encodeInboxCursor(row: { last_message_at: string | null; created_at: string; id: string }): string {
  return JSON.stringify({ lastMessageAt: row.last_message_at, createdAt: row.created_at, id: row.id })
}

// Achado 2 da fix wave final da 8.4: `options.before` chega do cliente (via a Server Action
// `listMoreConversations`) já como string opaca — não há garantia de que veio de
// `encodeInboxCursor`. Antes de interpolar os três campos crus na string de `.or()` abaixo,
// validamos a forma exata que o resto deste arquivo espera: `id` precisa ser um UUID de verdade
// e os dois timestamps precisam ser ISO válidos (ou `null`, no caso de `lastMessageAt`). Um
// cursor forjado com `,` ou `)` no lugar de um desses campos poderia remontar a árvore de
// filtros do `.or()` e provocar 400/500 — não haveria vazamento cross-org (o `.eq('organization_id', …)`
// continua sendo um AND separado, e a RLS aplica por cima de qualquer forma), mas a query nunca
// deveria nem tentar rodar com um cursor desse formato.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))
}

function decodeInboxCursor(cursor: string): InboxCursor {
  let parsed: unknown
  try {
    parsed = JSON.parse(cursor)
  } catch {
    throw new Error('Cursor de paginação inválido.')
  }
  if (typeof parsed !== 'object' || parsed === null) throw new Error('Cursor de paginação inválido.')
  const { id, createdAt, lastMessageAt } = parsed as Record<string, unknown>
  if (typeof id !== 'string' || !UUID_RE.test(id)) throw new Error('Cursor de paginação inválido.')
  if (!isIsoTimestamp(createdAt)) throw new Error('Cursor de paginação inválido.')
  if (lastMessageAt !== null && !isIsoTimestamp(lastMessageAt)) throw new Error('Cursor de paginação inválido.')
  return { lastMessageAt: lastMessageAt as string | null, createdAt, id }
}

// Achado 1 (Important) da fix wave final da 8.4: até aqui, `listConversationsForInboxWithClient`
// sempre trazia as N conversas mais recentes DA ORGANIZAÇÃO INTEIRA, e o filtro por papel
// (`defaultInboxFilter` / abas "Minhas" / "Não atribuídas" / "Arquivadas") era aplicado depois,
// no cliente, só sobre esse prefixo já carregado. Numa organização com mais conversas que
// `INBOX_PAGE_SIZE`, isso escondia conversas reais: um vendedor com conversas atribuídas mais
// antigas que a página carregada via "Nenhuma conversa neste filtro", e a aba "Arquivadas"
// praticamente sempre vazia (conversas fechadas tendem a ser as mais antigas). Este predicado
// aplica o filtro NA CONSULTA, então a paginação percorre só as linhas que interessam ao filtro
// ativo — trocar de filtro precisa reiniciar o cursor (feito no cliente, ver conversation-list.tsx).
function applyInboxFilter<
  Q extends {
    eq(column: 'status' | 'assignee_id', value: string): Q
    neq(column: 'status', value: string): Q
    is(column: 'assignee_id', value: null): Q
  },
>(query: Q, filter: InboxFilter, currentUserId?: string): Q {
  // "Arquivadas" é o único filtro que mostra conversas fechadas; nos demais elas ficam de fora
  // (mesma regra que já vivia em filterConversations, agora aplicada no servidor).
  if (filter === 'archived') return query.eq('status', 'closed')
  const withoutClosed = query.neq('status', 'closed')
  if (filter === 'mine') {
    if (!currentUserId) throw new Error('Filtro "Minhas" exige o usuário atual.')
    return withoutClosed.eq('assignee_id', currentUserId)
  }
  if (filter === 'unassigned') return withoutClosed.is('assignee_id', null)
  return withoutClosed
}

export async function listConversationsForInboxWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  options: {
    limit?: number
    before?: string
    filter?: InboxFilter
    currentUserId?: string
    // Só para teste — ver comentário acima da paginação de `unreadTotal` mais abaixo.
    unreadPageSize?: number
  } = {},
): Promise<InboxPage> {
  const limit = options.limit ?? INBOX_PAGE_SIZE
  const filter = options.filter ?? 'all'

  let query = applyInboxFilter(
    supabase
      .from('conversations')
      // Precisa ser um único literal de string (sem `+`): a tipagem do postgrest-js infere o shape
      // do retorno a partir do tipo literal exato passado a `.select`; concatenar strings amplia o
      // tipo para `string` e o retorno vira `GenericStringError`, quebrando o acesso a `row.contacts`
      // etc. mais abaixo (só aparece no `tsc`/build, não é um erro de runtime).
      .select(
        'id, channel, status, last_message_preview, last_message_at, unread_count, assignee_id, created_at, contacts(name), leads(name), profiles!conversations_assignee_id_fkey(full_name, email)',
      )
      .eq('organization_id', organizationId),
    filter,
    options.currentUserId,
  )
    // nullsFirst: false — conversa sem mensagem tem last_message_at nulo e iria para o topo.
    // Mesma classe de bug já corrigida 7x neste projeto. created_at desc é o desempate
    // dentro de um grupo de last_message_at (ou dentro do grupo de nulos); id desc é o
    // desempate final, único, para quando até created_at empata (ver cursor composto acima).
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit)

  if (options.before) {
    const cursor = decodeInboxCursor(options.before)
    query = cursor.lastMessageAt !== null
      ? query.or(
          [
            'last_message_at.is.null',
            `last_message_at.lt.${cursor.lastMessageAt}`,
            `and(last_message_at.eq.${cursor.lastMessageAt},created_at.lt.${cursor.createdAt})`,
            `and(last_message_at.eq.${cursor.lastMessageAt},created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
          ].join(','),
        )
      : query
          .is('last_message_at', null)
          .or(
            [
              `created_at.lt.${cursor.createdAt}`,
              `and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
            ].join(','),
          )
  }

  // Achado da re-revisão da fix wave final: PostgREST trunca em silêncio, sem erro, qualquer
  // SELECT que passe de `max_rows` (1000 por padrão) — a mesma classe de bug que a Task 14
  // caçou e corrigiu em 9 outras consultas deste projeto (ver `fetchAllRows` em
  // `src/server/reports/pagination.ts`). Uma organização com o filtro ativo casando mais de
  // 1000 conversas subcontaria `unreadTotal` em silêncio sem essa paginação. Tentativa de somar
  // no próprio Postgres via agregação do PostgREST (`select=unread_count.sum()`) foi verificada
  // contra o projeto real e rejeitada (`PGRST123 — Use of aggregate functions is not allowed`,
  // agregações estão desligadas neste projeto) — por isso o fallback é paginar e somar em JS,
  // igual ao resto do projeto. `.order('id')` dá ordem total (id é PK de `conversations`).
  const unreadQuery = fetchAllRows(
    () => applyInboxFilter(
      supabase.from('conversations').select('unread_count').eq('organization_id', organizationId),
      filter,
      options.currentUserId,
    ).order('id', { ascending: true }),
    options.unreadPageSize,
  ).catch(() => { throw new Error('Não foi possível contar as conversas não lidas.') })

  const [{ data, error }, unreadRows] = await Promise.all([query, unreadQuery])
  if (error) throw new Error('Não foi possível carregar as conversas.')

  const rows = data ?? []
  const entries = rows.map((row) => {
    const contact = row.contacts as unknown as { name: string } | null
    const lead = row.leads as unknown as { name: string } | null
    const assignee = row.profiles as unknown as { full_name: string | null; email: string } | null
    return {
      id: row.id,
      subjectName: contact?.name ?? lead?.name ?? 'Sem nome',
      channel: row.channel as ConversationChannel,
      status: row.status as ConversationStatus,
      lastMessagePreview: row.last_message_preview,
      lastMessageAt: row.last_message_at,
      unreadCount: row.unread_count,
      assigneeName: assignee ? (assignee.full_name ?? assignee.email) : null,
      assigneeId: row.assignee_id,
      createdAt: row.created_at,
    }
  })
  const last = rows[rows.length - 1]
  const nextCursor = rows.length === limit && last ? encodeInboxCursor(last) : null
  // Contagem de não lidas agregada no servidor sobre TODAS as linhas do filtro ativo, não sobre
  // o prefixo já carregado — somar só `entries`/`items` do lado do cliente subestimava o total
  // silenciosamente em qualquer organização com mais conversas não lidas do que cabe numa página.
  const unreadTotal = unreadRows.reduce((sum, r) => sum + r.unread_count, 0)
  return { entries, nextCursor, unreadTotal }
}

const SUBJECT_SEARCH_LIMIT = 20

export type InboxSubject = {
  id: string
  name: string
  kind: 'contact' | 'lead'
}

export async function listInboxSubjectsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  query: string,
  limit: number = SUBJECT_SEARCH_LIMIT,
): Promise<InboxSubject[]> {
  const term = query.trim()
  // Termo vazio devolve nada — é exatamente o ponto da task: antes, este caminho carregava todos
  // os contatos e leads da organização a cada navegação em /conversations/*.
  if (term === '') return []

  // `%` e `_` são curingas de LIKE e `,` quebra a sintaxe de filtro do PostgREST — escape
  // verificado empiricamente contra o ILIKE do PostgREST (não é o mesmo caminho que
  // tests/integration/filter-or-escaping.test.ts cobre: aquele exercita o combinador `.or()`,
  // este usa `.ilike()` direto).
  const escaped = term.replace(/[%_,]/g, (c) => `\\${c}`)
  const pattern = `%${escaped}%`

  // Cada consulta já busca `limit` linhas (não `limit` por fonte dividido de antemão) para que,
  // depois da distribuição abaixo, sobre material suficiente de qualquer uma das duas fontes
  // para preencher vagas ociosas da outra.
  const [contacts, leads] = await Promise.all([
    supabase
      .from('contacts')
      .select('id, name')
      .eq('organization_id', organizationId)
      .ilike('name', pattern)
      .order('name')
      .limit(limit),
    supabase
      .from('leads')
      .select('id, name')
      .eq('organization_id', organizationId)
      .ilike('name', pattern)
      .order('name')
      .limit(limit),
  ])

  if (contacts.error || leads.error) throw new Error('Não foi possível buscar contatos e leads.')

  const contactRows = (contacts.data ?? []).map((c) => ({ id: c.id, name: c.name, kind: 'contact' as const }))
  const leadRows = (leads.data ?? []).map((l) => ({ id: l.id, name: l.name, kind: 'lead' as const }))

  // Distribui as vagas entre as duas fontes em vez de simplesmente concatenar e cortar: um
  // `.slice(0, limit)` ingênuo sobre `[...contactRows, ...leadRows]` deixa leads permanentemente
  // invisíveis sempre que os contatos já preenchem `limit` posições sozinhos (achado Critical da
  // revisão). Reserva metade das vagas para cada fonte e, se uma delas não usa tudo o que
  // reservou, repassa o excedente para a outra.
  const half = Math.ceil(limit / 2)
  const pickedContacts = contactRows.slice(0, half)
  const pickedLeads = leadRows.slice(0, limit - pickedContacts.length)
  const remaining = limit - pickedContacts.length - pickedLeads.length
  const extra = remaining > 0
    ? [...contactRows.slice(pickedContacts.length), ...leadRows.slice(pickedLeads.length)].slice(0, remaining)
    : []

  return [...pickedContacts, ...pickedLeads, ...extra]
}

export async function getConversationThreadWithClient(
  supabase: SupabaseClient<Database>,
  conversationId: string,
): Promise<null | {
  channel: ConversationChannel
  messages: ThreadMessage[]
  sidePanel: SidePanelData
}> {
  const { data: conversation, error } = await supabase
    .from('conversations').select('*').eq('id', conversationId).maybeSingle()
  if (error) throw new Error('Não foi possível carregar a conversa.')
  if (!conversation) return null

  const organizationId = conversation.organization_id
  const isContact = conversation.contact_id !== null
  const subjectId = (conversation.contact_id ?? conversation.lead_id)!

  // Fase 1: o sujeito (contato ou lead) já traz as tags embutidas via
  // contact_tags(tags(...))/lead_tags(tags(...)) — não há query separada de tags.
  const { data: subjectRow } = isContact
    ? await supabase
        .from('contacts')
        .select('id, name, email, phone, contact_tags(tags(id, name, color))')
        .eq('id', subjectId)
        .maybeSingle()
    : await supabase
        .from('leads')
        .select('id, name, email, phone, lead_tags(tags(id, name, color))')
        .eq('id', subjectId)
        .maybeSingle()

  // Fase 2: o restante, independente entre si e do sujeito.
  const [
    { data: messagesRaw },
    { data: dealRows },
    { data: taskRows },
    memberRows,
  ] = await Promise.all([
    supabase
      .from('messages')
      .select('id, direction, body, sent_at, profiles(full_name, email)')
      .eq('conversation_id', conversationId)
      .order('sent_at', { ascending: true }),
    isContact
      ? supabase.from('deals').select('id, title, pipeline_stages(name)').eq('contact_id', subjectId)
      : Promise.resolve({ data: [] as { id: string; title: string; pipeline_stages: { name: string } | null }[] }),
    supabase
      .from('tasks')
      .select('id, title')
      .eq(isContact ? 'contact_id' : 'lead_id', subjectId)
      .eq('status', 'pending'),
    fetchAllRows(() =>
      supabase
        .from('memberships')
        .select('user_id, profiles(id, full_name, email)')
        .eq('organization_id', organizationId)
        .order('id', { ascending: true }),
    ),
  ])

  const messages: ThreadMessage[] = (messagesRaw ?? []).map((m) => {
    const author = m.profiles as unknown as { full_name: string | null; email: string } | null
    return {
      id: m.id,
      direction: m.direction,
      body: m.body,
      sentAt: m.sent_at,
      authorName: author ? (author.full_name ?? author.email) : null,
    }
  })

  const subject = subjectRow as unknown as {
    id: string
    name: string
    email: string | null
    phone: string | null
    contact_tags?: { tags: { id: string; name: string; color: string } }[]
    lead_tags?: { tags: { id: string; name: string; color: string } }[]
  }
  const tags = (subject.contact_tags ?? subject.lead_tags ?? []).map((t) => t.tags)

  const deals = (dealRows ?? []).map((d) => ({
    id: d.id,
    title: d.title,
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
      id: subject.id,
      name: subject.name,
      email: subject.email,
      phone: subject.phone,
    },
    tags,
    deals,
    openTasks: (taskRows ?? []).map((t) => ({ id: t.id, title: t.title })),
    owners,
  }

  return {
    channel: conversation.channel as ConversationChannel,
    messages,
    sidePanel,
  }
}
