import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { validateAutomationGraph, type AutomationGraph, type AutomationTriggerType } from '@/lib/automation-graph'
import { graphToSteps } from '@/lib/automations/graph-to-steps'
import type { AutomationStepList } from '@/lib/automations/steps'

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

// Ponte da Fase 9.1: o editor de canvas (Fase 9.2 vai substituí-lo) continua
// gravando `graph`, mas o motor novo (`automation-enrollments.ts`) executa a
// partir de `steps`. Convertemos aqui, no momento de gravar, para as duas
// colunas ficarem sempre coerentes.
//
// `graphToSteps` pode recusar um grafo que `validateAutomationGraph` (regra
// antiga, mais permissiva) aceitou — por exemplo uma cadeia de condições em
// série que ultrapassa o limite de aninhamento do novo formato. Preferimos
// recusar o salvamento com uma explicação em português a gravar um `steps`
// que o motor não consegue executar; a técnica (`reason`) fica só como
// complemento, não como a mensagem inteira.
export function convertGraphToSteps(graph: AutomationGraph): AutomationStepList {
  const convertido = graphToSteps(graph)
  if (!convertido.ok) {
    throw new Error(
      'Não foi possível salvar: este fluxo tem uma estrutura que a automação ainda não suporta ' +
      '(por exemplo, um passo com mais de uma saída ligada, ou mais de 5 condições encadeadas em ' +
      `sequência). Ajuste o fluxo e tente novamente. Detalhe técnico: ${convertido.reason}`,
    )
  }
  return convertido.steps
}

export async function createAutomationWithClient(
  supabase: SupabaseClient<Database>, organizationId: string, input: CreateAutomationInput,
): Promise<AutomationRow> {
  assertValidGraph(input.graph)
  const steps = convertGraphToSteps(input.graph)

  const { data, error } = await supabase
    .from('automations')
    .insert({
      organization_id: organizationId, name: input.name, description: input.description ?? null,
      trigger_type: input.triggerType, trigger_config: input.triggerConfig as never,
      graph: input.graph as never, steps: steps as never, created_by: input.createdBy,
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
  let steps = input.graph ? convertGraphToSteps(input.graph) : undefined

  // Guarda contra APAGAR passos em silêncio: um grafo só-gatilho é válido
  // para `validateAutomationGraph` e converte para lista vazia. Sem isto,
  // abrir e salvar no editor uma automação cujos passos foram escritos fora
  // do canvas (o seed hoje; a UI da Fase 9.2 amanhã) zera a coluna `steps`
  // sem erro nenhum, e a automação para de fazer qualquer coisa.
  //
  // Mesma postura de `scripts/migrate-graph-to-steps.ts`, que recusa lista
  // vazia: preservar o que já existe é sempre mais barato do que descobrir
  // depois que a automação foi esvaziada. Só ignoramos a conversão vazia — o
  // resto do update (nome, descrição, grafo) segue normalmente.
  if (steps && steps.length === 0) {
    const { data: atual } = await supabase
      .from('automations').select('steps').eq('id', automationId).maybeSingle()
    const passosAtuais = atual?.steps
    if (Array.isArray(passosAtuais) && passosAtuais.length > 0) steps = undefined
  }

  const { data, error } = await supabase
    .from('automations')
    .update({
      ...input,
      graph: input.graph as never,
      ...(steps ? { steps: steps as never } : {}),
      updated_at: new Date().toISOString(),
    })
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
