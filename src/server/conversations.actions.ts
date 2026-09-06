'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createConversationWithClient, assignConversationWithClient, setConversationStatusWithClient,
  sendMessageWithClient, logInboundMessageWithClient, markConversationReadWithClient,
  listConversationsForInboxWithClient, listInboxSubjectsWithClient,
  type ConversationRow, type MessageRow, type InboxPage, type InboxSubject,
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

export async function listMoreConversations(
  organizationId: string, before: string,
): Promise<ActionResult<InboxPage>> {
  try {
    const supabase = await createClient()
    const data = await listConversationsForInboxWithClient(supabase, organizationId, { before })
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function searchInboxSubjects(
  organizationId: string, query: string,
): Promise<ActionResult<InboxSubject[]>> {
  try {
    const supabase = await createClient()
    const data = await listInboxSubjectsWithClient(supabase, organizationId, query)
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
