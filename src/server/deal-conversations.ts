import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ConversationChannel } from '@/lib/conversations'
import type { ThreadMessage } from '@/lib/conversation-types'

export type DealConversation = {
  id: string
  channel: ConversationChannel
  unreadCount: number
  lastMessageAt: string | null
  messages: ThreadMessage[]
}

/**
 * Conversas do contato do negócio, com as mensagens já carregadas, para o painel
 * lateral do quadro (spec C.4). Uma consulta de conversas e uma de mensagens —
 * não uma consulta por conversa.
 *
 * Divergência do brief: o `select` de mensagens ali assumia uma coluna própria
 * `author_id` explícita na projeção. O código real (`getConversationThreadWithClient`
 * em `src/server/conversations.ts`) não seleciona `author_id` — só embute
 * `profiles(full_name, email)`, que o PostgREST resolve sozinho pela única FK de
 * `messages` para `profiles` (`messages_author_id_fkey`). Aqui usamos exatamente o
 * mesmo `select`, só acrescentando `conversation_id` (ausente lá porque aquela função
 * já filtra por uma única conversa; aqui a mesma consulta cobre várias de uma vez e
 * precisa da coluna para agrupar as mensagens por conversa).
 */
export async function loadDealConversationsWithClient(
  supabase: SupabaseClient<Database>,
  contactId: string | null,
): Promise<DealConversation[]> {
  if (!contactId) return []

  const { data: conversations, error } = await supabase
    .from('conversations')
    .select('id, channel, unread_count, last_message_at')
    .eq('contact_id', contactId)
    .order('last_message_at', { ascending: false, nullsFirst: false })
  if (error) throw new Error('Não foi possível carregar as conversas do negócio.')
  if (!conversations || conversations.length === 0) return []

  const { data: messages } = await supabase
    .from('messages')
    .select('id, conversation_id, direction, body, sent_at, profiles(full_name, email)')
    .in('conversation_id', conversations.map((c) => c.id))
    .order('sent_at', { ascending: true })

  const byConversation = new Map<string, ThreadMessage[]>()
  for (const row of messages ?? []) {
    const author = row.profiles as unknown as { full_name: string | null; email: string } | null
    const list = byConversation.get(row.conversation_id) ?? []
    list.push({
      id: row.id,
      direction: row.direction,
      body: row.body,
      sentAt: row.sent_at,
      authorName: author ? (author.full_name ?? author.email) : null,
    })
    byConversation.set(row.conversation_id, list)
  }

  return conversations.map((c) => ({
    id: c.id,
    channel: c.channel as ConversationChannel,
    unreadCount: c.unread_count,
    lastMessageAt: c.last_message_at,
    messages: byConversation.get(c.id) ?? [],
  }))
}
