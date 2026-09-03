import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type FavoriteEntityType = 'report' | 'pipeline'

export async function listFavoriteEntityIdsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  userId: string,
  entityType: FavoriteEntityType,
): Promise<string[]> {
  const { data, error } = await supabase
    .from('favorites')
    .select('entity_id')
    .eq('organization_id', organizationId)
    .eq('user_id', userId)
    .eq('entity_type', entityType)
    .order('created_at')
  if (error) throw new Error('Não foi possível carregar os favoritos.')
  return (data ?? []).map((r) => r.entity_id)
}

export async function addFavoriteWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  userId: string,
  entityType: FavoriteEntityType,
  entityId: string,
): Promise<void> {
  const { error } = await supabase
    .from('favorites')
    .insert({ organization_id: organizationId, user_id: userId, entity_type: entityType, entity_id: entityId })
  if (error && error.code !== '23505') throw new Error('Não foi possível favoritar.')
}

export async function removeFavoriteWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  userId: string,
  entityType: FavoriteEntityType,
  entityId: string,
): Promise<void> {
  const { error } = await supabase
    .from('favorites')
    .delete()
    .eq('organization_id', organizationId).eq('user_id', userId).eq('entity_type', entityType).eq('entity_id', entityId)
  if (error) throw new Error('Não foi possível desfavoritar.')
}
