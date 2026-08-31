'use server'

import { createClient } from '@/lib/supabase/server'
import { createActivityWithClient } from './activities'
import type { ActivityInput } from './activities'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Activity = Database['public']['Tables']['activities']['Row']

export async function createActivity(organizationId: string, input: ActivityInput): Promise<ActionResult<Activity>> {
  try {
    const supabase = await createClient()
    const data = await createActivityWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
