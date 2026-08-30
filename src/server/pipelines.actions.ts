'use server'

import { createClient } from '@/lib/supabase/server'
import { createDefaultPipelineWithClient } from './pipelines'
import type { Database } from '@/types/database.types'
import type { ActionResult } from './action-result'

type Pipeline = Database['public']['Tables']['pipelines']['Row']

export async function createDefaultPipeline(
  organizationId: string,
  name: string
): Promise<ActionResult<Pipeline>> {
  try {
    const supabase = await createClient()
    const data = await createDefaultPipelineWithClient(supabase, organizationId, name)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
