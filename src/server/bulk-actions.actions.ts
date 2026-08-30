'use server'

import { createClient } from '@/lib/supabase/server'
import {
  bulkUpdateOwnerWithClient, bulkAddTagWithClient, bulkRemoveTagWithClient, bulkDeleteWithClient,
} from './bulk-actions'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'

export async function bulkUpdateOwner(entityType: EntityType, ids: string[], ownerId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkUpdateOwnerWithClient(supabase, entityType, ids, ownerId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function bulkAddTag(entityType: EntityType, ids: string[], tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkAddTagWithClient(supabase, entityType, ids, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function bulkRemoveTag(entityType: EntityType, ids: string[], tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkRemoveTagWithClient(supabase, entityType, ids, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function bulkDelete(entityType: EntityType, ids: string[]): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await bulkDeleteWithClient(supabase, entityType, ids)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
