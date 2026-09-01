'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createAutomationWithClient, updateAutomationWithClient, toggleAutomationActiveWithClient,
  deleteAutomationWithClient, listAutomationRunsWithClient,
  type AutomationRow, type AutomationRunRow, type CreateAutomationInput,
} from './automations'
import type { AutomationGraph } from '@/lib/automation-graph'
import type { ActionResult } from './action-result'

export async function createAutomation(
  organizationId: string, input: Omit<CreateAutomationInput, 'createdBy'>,
): Promise<ActionResult<AutomationRow>> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, message: 'Sessão expirada. Entre novamente.' }
    const data = await createAutomationWithClient(supabase, organizationId, { ...input, createdBy: user.id })
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateAutomation(
  automationId: string, input: Partial<{ name: string; description: string | null; graph: AutomationGraph }>,
): Promise<ActionResult<AutomationRow>> {
  try {
    const supabase = await createClient()
    const data = await updateAutomationWithClient(supabase, automationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function toggleAutomationActive(automationId: string, isActive: boolean): Promise<ActionResult<AutomationRow>> {
  try {
    const supabase = await createClient()
    const data = await toggleAutomationActiveWithClient(supabase, automationId, isActive)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteAutomation(automationId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteAutomationWithClient(supabase, automationId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function listAutomationRuns(automationId: string, limit?: number): Promise<ActionResult<AutomationRunRow[]>> {
  try {
    const supabase = await createClient()
    const data = await listAutomationRunsWithClient(supabase, automationId, limit)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
