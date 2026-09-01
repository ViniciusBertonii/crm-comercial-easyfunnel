import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { validateAutomationGraph, type AutomationGraph, type AutomationTriggerType } from '@/lib/automation-graph'

export type AutomationRow = Database['public']['Tables']['automations']['Row']
export type AutomationRunRow = Database['public']['Tables']['automation_runs']['Row']

export type CreateAutomationInput = {
  name: string
  description?: string
  triggerType: AutomationTriggerType
  triggerConfig: Record<string, unknown>
  graph: AutomationGraph
  createdBy: string
}

function assertValidGraph(graph: AutomationGraph) {
  const result = validateAutomationGraph(graph)
  if (!result.valid) throw new Error(result.errors.join(' '))
}

export async function createAutomationWithClient(
  supabase: SupabaseClient<Database>, organizationId: string, input: CreateAutomationInput,
): Promise<AutomationRow> {
  assertValidGraph(input.graph)

  const { data, error } = await supabase
    .from('automations')
    .insert({
      organization_id: organizationId, name: input.name, description: input.description ?? null,
      trigger_type: input.triggerType, trigger_config: input.triggerConfig as never,
      graph: input.graph as never, created_by: input.createdBy,
    })
    .select()
    .single()
  if (error) throw new Error('Não foi possível criar a automação.')
  return data
}

export async function updateAutomationWithClient(
  supabase: SupabaseClient<Database>, automationId: string,
  input: Partial<{ name: string; description: string | null; graph: AutomationGraph }>,
): Promise<AutomationRow> {
  if (input.graph) assertValidGraph(input.graph)

  const { data, error } = await supabase
    .from('automations')
    .update({ ...input, graph: input.graph as never, updated_at: new Date().toISOString() })
    .eq('id', automationId)
    .select()
    .single()
  if (error) throw new Error('Não foi possível atualizar a automação.')
  return data
}

export async function toggleAutomationActiveWithClient(
  supabase: SupabaseClient<Database>, automationId: string, isActive: boolean,
): Promise<AutomationRow> {
  const { data, error } = await supabase
    .from('automations').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('id', automationId).select().single()
  if (error) throw new Error('Não foi possível alterar o status da automação.')
  return data
}

export async function deleteAutomationWithClient(supabase: SupabaseClient<Database>, automationId: string): Promise<void> {
  const { error } = await supabase.from('automations').delete().eq('id', automationId)
  if (error) throw new Error('Não foi possível excluir a automação.')
}

export async function listAutomationsForOrgWithClient(
  supabase: SupabaseClient<Database>, organizationId: string,
): Promise<AutomationRow[]> {
  const { data, error } = await supabase
    .from('automations').select('*').eq('organization_id', organizationId).order('created_at', { ascending: false })
  if (error) throw new Error('Não foi possível carregar as automações.')
  return data ?? []
}

export async function getAutomationWithClient(
  supabase: SupabaseClient<Database>, automationId: string,
): Promise<AutomationRow | null> {
  const { data, error } = await supabase.from('automations').select('*').eq('id', automationId).maybeSingle()
  if (error) throw new Error('Não foi possível carregar a automação.')
  return data
}

export async function listAutomationRunsWithClient(
  supabase: SupabaseClient<Database>, automationId: string, limit = 20,
): Promise<AutomationRunRow[]> {
  const { data, error } = await supabase
    .from('automation_runs').select('*').eq('automation_id', automationId).order('created_at', { ascending: false }).limit(limit)
  if (error) throw new Error('Não foi possível carregar o histórico de execução.')
  return data ?? []
}
