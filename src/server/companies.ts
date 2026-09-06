import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { throwUpdateError } from './visibility-errors'

export type CompanyInput = {
  name: string
  domain?: string
  segment?: string
  size?: string
  phone?: string
  address?: string
  city?: string
  state?: string
  country?: string
  owner_id?: string | null
  description?: string
}

export async function createCompanyWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: CompanyInput
) {
  const { data, error } = await supabase
    .from('companies')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a empresa.')
  return data
}

export async function updateCompanyWithClient(
  supabase: SupabaseClient<Database>,
  companyId: string,
  input: Partial<CompanyInput>
) {
  const { data, error } = await supabase
    .from('companies')
    .update(input)
    .eq('id', companyId)
    .select()
    .single()

  if (error) throwUpdateError(error, 'Não foi possível atualizar a empresa.')
  return data
}

export async function deleteCompanyWithClient(supabase: SupabaseClient<Database>, companyId: string) {
  const { data, error } = await supabase.from('companies').delete().eq('id', companyId).select()
  if (error) throw new Error('Não foi possível excluir a empresa.')
  if (!data || data.length === 0) throw new Error('Empresa não encontrada.')
}
