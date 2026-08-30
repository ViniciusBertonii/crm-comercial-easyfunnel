'use server'

import { createClient } from '@/lib/supabase/server'
import { createSavedViewWithClient, updateSavedViewWithClient, deleteSavedViewWithClient } from './saved-views'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type SavedView = Database['public']['Tables']['saved_views']['Row']
type SavedViewState = Parameters<typeof createSavedViewWithClient>[5]

export async function createSavedView(
  organizationId: string, ownerId: string, entityType: EntityType, name: string, state: SavedViewState
): Promise<ActionResult<SavedView>> {
  try {
    const supabase = await createClient()
    const data = await createSavedViewWithClient(supabase, organizationId, ownerId, entityType, name, state)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateSavedView(
  viewId: string, input: Partial<{ name: string } & SavedViewState>
): Promise<ActionResult<SavedView>> {
  try {
    const supabase = await createClient()
    const data = await updateSavedViewWithClient(supabase, viewId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteSavedView(viewId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteSavedViewWithClient(supabase, viewId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
