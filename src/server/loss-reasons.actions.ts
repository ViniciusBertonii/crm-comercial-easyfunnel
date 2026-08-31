'use server'

import { createClient } from '@/lib/supabase/server'
import { createLossReasonWithClient, updateLossReasonWithClient, deleteLossReasonWithClient } from './loss-reasons'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type LossReason = Database['public']['Tables']['loss_reasons']['Row']

export async function createLossReason(organizationId: string, label: string): Promise<ActionResult<LossReason>> {
  try {
    const supabase = await createClient()
    const data = await createLossReasonWithClient(supabase, organizationId, label)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateLossReason(id: string, label: string): Promise<ActionResult<LossReason>> {
  try {
    const supabase = await createClient()
    const data = await updateLossReasonWithClient(supabase, id, label)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteLossReason(id: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteLossReasonWithClient(supabase, id)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
