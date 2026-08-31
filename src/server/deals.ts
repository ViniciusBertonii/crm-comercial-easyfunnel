import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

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
  input: Partial<DealInput>
) {
  const { data, error } = await supabase
    .from('deals')
    .update(input)
    .eq('id', dealId)
    .select()
    .single()

  if (error) throw new Error('Não foi possível atualizar o negócio.')
  return data
}

export async function deleteDealWithClient(supabase: SupabaseClient<Database>, dealId: string) {
  const { data, error } = await supabase.from('deals').delete().eq('id', dealId).select()
  if (error) throw new Error('Não foi possível excluir o negócio.')
  if (!data || data.length === 0) throw new Error('Negócio não encontrado.')
}
