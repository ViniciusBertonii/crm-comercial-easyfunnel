'use server'

import { createClient } from '@/lib/supabase/server'
import { addFavoriteWithClient, removeFavoriteWithClient } from './favorites'
import type { FavoriteEntityType } from './favorites'
import type { ActionResult } from './action-result'

export async function toggleFavorite(
  organizationId: string,
  userId: string,
  entityType: FavoriteEntityType,
  entityId: string,
  isFavorite: boolean,
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    if (isFavorite) await addFavoriteWithClient(supabase, organizationId, userId, entityType, entityId)
    else await removeFavoriteWithClient(supabase, organizationId, userId, entityType, entityId)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}
