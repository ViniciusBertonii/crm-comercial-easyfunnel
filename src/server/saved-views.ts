import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { EntityType } from './entity-tables'

type SavedViewState = {
  filters: { combinator: 'and' | 'or'; conditions: { field: string; operator: string; value: unknown }[] }
  columns: { visible: string[]; order: string[]; widths: Record<string, number> }
  sort: { field: string; direction: 'asc' | 'desc' }
}

export async function createSavedViewWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  ownerId: string,
  entityType: EntityType,
  name: string,
  state: SavedViewState
) {
  const { data, error } = await supabase
    .from('saved_views')
    .insert({
      organization_id: organizationId, owner_id: ownerId, entity_type: entityType, name,
      filters: state.filters as never, columns: state.columns as never, sort: state.sort as never,
    })
    .select()
    .single()

  if (error) throw new Error('Não foi possível salvar a view.')
  return data
}

export async function updateSavedViewWithClient(
  supabase: SupabaseClient<Database>,
  viewId: string,
  input: Partial<{ name: string } & SavedViewState>
) {
  const { data, error } = await supabase.from('saved_views').update(input as never).eq('id', viewId).select().single()
  if (error) throw new Error('Não foi possível atualizar a view.')
  return data
}

export async function deleteSavedViewWithClient(supabase: SupabaseClient<Database>, viewId: string) {
  const { data, error } = await supabase.from('saved_views').delete().eq('id', viewId).select()
  if (error) throw new Error('Não foi possível excluir a view.')
  if (!data || data.length === 0) throw new Error('View não encontrada.')
}

export async function listSavedViewsWithClient(
  supabase: SupabaseClient<Database>,
  ownerId: string,
  entityType: EntityType
) {
  const { data, error } = await supabase
    .from('saved_views')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('entity_type', entityType)
    .order('created_at')

  if (error) throw new Error('Não foi possível carregar as views salvas.')
  return data
}
