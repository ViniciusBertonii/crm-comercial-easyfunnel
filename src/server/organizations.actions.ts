'use server'

import { createClient } from '@/lib/supabase/server'
import { createOrganizationWithClient } from './organizations'
import type { Database } from '@/types/database.types'
import type { ActionResult } from './action-result'

type Organization = Database['public']['Tables']['organizations']['Row']

export async function createOrganization(name: string): Promise<ActionResult<Organization>> {
  try {
    const supabase = await createClient()
    const data = await createOrganizationWithClient(supabase, name)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
