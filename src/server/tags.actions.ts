'use server'

import { createClient } from '@/lib/supabase/server'
import { createTagWithClient, attachTagWithClient, detachTagWithClient } from './tags'
import type { EntityType } from './entity-tables'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Tag = Database['public']['Tables']['tags']['Row']

export async function createTag(organizationId: string, name: string, color?: string): Promise<ActionResult<Tag>> {
  try {
    const supabase = await createClient()
    const data = await createTagWithClient(supabase, organizationId, name, color)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function attachTag(entityType: EntityType, entityId: string, tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await attachTagWithClient(supabase, entityType, entityId, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function detachTag(entityType: EntityType, entityId: string, tagId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await detachTagWithClient(supabase, entityType, entityId, tagId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
