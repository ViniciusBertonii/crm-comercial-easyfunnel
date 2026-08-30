'use server'

import { createClient } from '@/lib/supabase/server'
import { createLeadWithClient, updateLeadWithClient, deleteLeadWithClient } from './leads'
import type { LeadInput } from './leads'
import { findDuplicatesWithClient } from './duplicates'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Lead = Database['public']['Tables']['leads']['Row']

export async function createLead(organizationId: string, input: LeadInput): Promise<ActionResult<Lead>> {
  try {
    const supabase = await createClient()
    const data = await createLeadWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateLead(leadId: string, input: Partial<LeadInput>): Promise<ActionResult<Lead>> {
  try {
    const supabase = await createClient()
    const data = await updateLeadWithClient(supabase, leadId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteLead(leadId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteLeadWithClient(supabase, leadId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function checkDuplicates(
  organizationId: string,
  criteria: { email?: string; phone?: string }
): Promise<ActionResult<Awaited<ReturnType<typeof findDuplicatesWithClient>>>> {
  try {
    const supabase = await createClient()
    const data = await findDuplicatesWithClient(supabase, organizationId, criteria)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
