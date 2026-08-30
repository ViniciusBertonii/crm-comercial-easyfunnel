import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { tableForEntity, tagJunctionForEntity, tagColumnForEntity, type EntityType } from './entity-tables'

export async function bulkUpdateOwnerWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[],
  ownerId: string
) {
  const table = tableForEntity(entityType)
  const { error } = await supabase.from(table).update({ owner_id: ownerId } as never).in('id', ids)
  if (error) throw new Error('Não foi possível atualizar o responsável em massa.')
}

export async function bulkAddTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[],
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const rows = ids.map((id) => ({ [column]: id, tag_id: tagId }))
  const { error } = await supabase
    .from(junction)
    .upsert(rows as never, { onConflict: `${column},tag_id`, ignoreDuplicates: true })
  if (error) throw new Error('Não foi possível adicionar a tag em massa.')
}

export async function bulkRemoveTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[],
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const { error } = await supabase.from(junction).delete().in(column, ids).eq('tag_id', tagId)
  if (error) throw new Error('Não foi possível remover a tag em massa.')
}

export async function bulkDeleteWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  ids: string[]
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const table = tableForEntity(entityType)

  // First, delete all tags for these records to prevent cascade delete issues with activity_log triggers
  const { error: tagError } = await supabase.from(junction).delete().in(column, ids)
  if (tagError) throw new Error('Não foi possível excluir os registros selecionados.')

  // Then delete the records
  const { error } = await supabase.from(table).delete().in('id', ids)
  if (error) throw new Error('Não foi possível excluir os registros selecionados.')
}
