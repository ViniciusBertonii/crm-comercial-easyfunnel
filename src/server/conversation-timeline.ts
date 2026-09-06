import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { truncatePreview, type TimelineMessageItem } from '@/lib/conversation-types'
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
    body: truncatePreview(m.body),
    sent_at: m.sent_at,
  }))
}
