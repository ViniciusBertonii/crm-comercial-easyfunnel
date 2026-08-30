import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { EntityType } from './entity-tables'

export async function createNoteWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  recordType: EntityType,
  recordId: string,
  authorId: string,
  content: string
) {
  const { data, error } = await supabase
    .from('notes')
    .insert({ organization_id: organizationId, record_type: recordType, record_id: recordId, author_id: authorId, content })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a nota.')
  return data
}

export async function updateNoteWithClient(supabase: SupabaseClient<Database>, noteId: string, content: string) {
  const { data, error } = await supabase.from('notes').update({ content }).eq('id', noteId).select().single()
  if (error) throw new Error('Não foi possível atualizar a nota.')
  return data
}

export async function deleteNoteWithClient(supabase: SupabaseClient<Database>, noteId: string) {
  const { data, error } = await supabase.from('notes').delete().eq('id', noteId).select()
  if (error) throw new Error('Não foi possível excluir a nota.')
  if (!data || data.length === 0) throw new Error('Nota não encontrada.')
}

export async function togglePinNoteWithClient(supabase: SupabaseClient<Database>, noteId: string, pinned: boolean) {
  const { data, error } = await supabase.from('notes').update({ pinned }).eq('id', noteId).select().single()
  if (error) throw new Error('Não foi possível fixar/desafixar a nota.')
  return data
}

export async function listNotesWithClient(supabase: SupabaseClient<Database>, recordId: string) {
  const { data, error } = await supabase
    .from('notes')
    .select('*')
    .eq('record_id', recordId)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false })

  if (error) throw new Error('Não foi possível carregar as notas.')
  return data
}
