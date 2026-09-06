import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { throwUpdateError } from './visibility-errors'

export type DealInput = {
  title: string
  pipeline_id: string
  stage_id: string
  contact_id?: string | null
  company_id?: string | null
  value?: number | null
  owner_id?: string | null
  expected_close_date?: string | null
  probability?: number | null
  source?: string
  description?: string
}

// A etapa de um negócio só pode mudar via RPC `move_deal_to_stage` (garante motivo de perda e
// `closed_at`) — `updateDealWithClient` não pode aceitar `stage_id`/`pipeline_id`, senão essa
// invariante seria contornável por uma edição comum do negócio.
export type DealUpdateInput = Omit<DealInput, 'pipeline_id' | 'stage_id'>

export async function createDealWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: DealInput
) {
  if (!input.contact_id && !input.company_id) {
    throw new Error('Informe pelo menos um contato ou empresa.')
  }

  const { data, error } = await supabase
    .from('deals')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o negócio.')
  return data
}

export async function updateDealWithClient(
  supabase: SupabaseClient<Database>,
  dealId: string,
  input: Partial<DealUpdateInput>
) {
  // Defesa em profundidade: o tipo já exclui pipeline_id/stage_id, mas um chamador em JS puro
  // (sem checagem de tipo) ainda poderia enviá-los — removemos em runtime antes do update para
  // que a única forma de mudar a etapa de um negócio continue sendo move_deal_to_stage.
  const { pipeline_id: _pipelineId, stage_id: _stageId, ...safeInput } = input as Partial<DealInput>

  const { data, error } = await supabase
    .from('deals')
    .update(safeInput)
    .eq('id', dealId)
    .select()
    .single()

  if (error) throwUpdateError(error, 'Não foi possível atualizar o negócio.')
  return data
}

export async function deleteDealWithClient(supabase: SupabaseClient<Database>, dealId: string) {
  const { data, error } = await supabase.from('deals').delete().eq('id', dealId).select()
  if (error) throw new Error('Não foi possível excluir o negócio.')
  if (!data || data.length === 0) throw new Error('Negócio não encontrado.')
}
