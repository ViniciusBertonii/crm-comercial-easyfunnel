'use server'

import { createClient } from '@/lib/supabase/server'
import { searchEntitiesWithClient } from './search'
import type { ActionResult } from './action-result'
import type { SearchResult } from './search'

export type { SearchResult }

export async function searchEntities(
  organizationId: string, query: string
): Promise<ActionResult<Awaited<ReturnType<typeof searchEntitiesWithClient>>>> {
  try {
    const supabase = await createClient()
    const data = await searchEntitiesWithClient(supabase, organizationId, query)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
