'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createNoteWithClient, updateNoteWithClient, deleteNoteWithClient, togglePinNoteWithClient,
} from './notes'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Note = Database['public']['Tables']['notes']['Row']

/**
 * O autor é derivado da sessão, nunca recebido do cliente: com um `authorId` vindo do componente,
 * qualquer membro autenticado da organização podia atribuir uma nota a um colega adulterando a
 * requisição. A função pura `createNoteWithClient` continua recebendo `authorId` explícito — é
 * assim que ela é testável direto contra o Postgres local.
 */
export async function createNote(
  organizationId: string, recordType: EntityType, recordId: string, content: string
): Promise<ActionResult<Note>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, message: 'Sessão expirada. Entre novamente.' }
    const data = await createNoteWithClient(supabase, organizationId, recordType, recordId, user.id, content)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateNote(noteId: string, content: string): Promise<ActionResult<Note>> {
  try {
    const supabase = await createClient()
    const data = await updateNoteWithClient(supabase, noteId, content)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteNote(noteId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteNoteWithClient(supabase, noteId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function togglePinNote(noteId: string, pinned: boolean): Promise<ActionResult<Note>> {
  try {
    const supabase = await createClient()
    const data = await togglePinNoteWithClient(supabase, noteId, pinned)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
