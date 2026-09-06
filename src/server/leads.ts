import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { throwUpdateError } from './visibility-errors'

export type LeadInput = {
  name: string
  phone?: string
  email?: string
  company_id?: string | null
  position?: string
  city?: string
  state?: string
  country?: string
  source?: string
  campaign?: string
  owner_id?: string | null
  status?: Database['public']['Enums']['lead_status']
  temperature?: Database['public']['Enums']['lead_temperature']
  description?: string
}

export async function createLeadWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: LeadInput
) {
  const { data, error } = await supabase
    .from('leads')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o lead.')
  return data
}

export async function updateLeadWithClient(
  supabase: SupabaseClient<Database>,
  leadId: string,
  input: Partial<LeadInput>
) {
  const { data, error } = await supabase
    .from('leads')
    .update(input)
    .eq('id', leadId)
    .select()
    .single()

  if (error) throwUpdateError(error, 'Não foi possível atualizar o lead.')
  return data
}

export async function deleteLeadWithClient(supabase: SupabaseClient<Database>, leadId: string) {
  const { data, error } = await supabase.from('leads').delete().eq('id', leadId).select()
  if (error) throw new Error('Não foi possível excluir o lead.')
  if (!data || data.length === 0) throw new Error('Lead não encontrado.')
}
