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
    } as never)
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
