'use server'

import { createClient } from '@/lib/supabase/server'
import { createDealWithClient, updateDealWithClient, deleteDealWithClient } from './deals'
import type { DealInput, DealUpdateInput } from './deals'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Deal = Database['public']['Tables']['deals']['Row']

export async function createDeal(organizationId: string, input: DealInput): Promise<ActionResult<Deal>> {
  try {
    const supabase = await createClient()
    const data = await createDealWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateDeal(dealId: string, input: Partial<DealUpdateInput>): Promise<ActionResult<Deal>> {
  try {
    const supabase = await createClient()
    const data = await updateDealWithClient(supabase, dealId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteDeal(dealId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteDealWithClient(supabase, dealId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function moveDealToStage(
  dealId: string, stageId: string, lossReasonId?: string
): Promise<ActionResult<Deal>> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('move_deal_to_stage', {
      p_deal_id: dealId, p_stage_id: stageId, p_loss_reason_id: lossReasonId,
    })
    if (error) throw new Error(error.message)
    return { ok: true, data: data as Deal }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
