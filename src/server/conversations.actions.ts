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
