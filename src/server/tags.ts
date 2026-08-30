import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { tagJunctionForEntity, tagColumnForEntity, type EntityType } from './entity-tables'

export async function createTagWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  name: string,
  color?: string
) {
  const { data, error } = await supabase
    .from('tags')
    .insert({ organization_id: organizationId, name, ...(color ? { color } : {}) })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a tag. Verifique se o nome já não existe.')
  return data
}

export async function attachTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  entityId: string,
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const { error } = await supabase.from(junction).insert({ [column]: entityId, tag_id: tagId } as never)
  if (error) throw new Error('Não foi possível anexar a tag.')
}

export async function detachTagWithClient(
  supabase: SupabaseClient<Database>,
  entityType: EntityType,
  entityId: string,
  tagId: string
) {
  const junction = tagJunctionForEntity(entityType)
  const column = tagColumnForEntity(entityType)
  const { error } = await supabase.from(junction).delete().eq(column as never, entityId).eq('tag_id', tagId)
  if (error) throw new Error('Não foi possível remover a tag.')
}
