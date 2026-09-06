import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { throwUpdateError } from './visibility-errors'

export type ContactInput = {
  name: string
  avatar_url?: string
  email?: string
  phone?: string
  whatsapp?: string
  position?: string
  company_id?: string | null
  birthday?: string
  city?: string
  state?: string
  country?: string
  owner_id?: string | null
  source?: string
  description?: string
}

export async function createContactWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: ContactInput
) {
  const { data, error } = await supabase
    .from('contacts')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o contato.')
  return data
}

export async function updateContactWithClient(
  supabase: SupabaseClient<Database>,
  contactId: string,
  input: Partial<ContactInput>
) {
  const { data, error } = await supabase
    .from('contacts')
    .update(input)
    .eq('id', contactId)
    .select()
    .single()

  if (error) throwUpdateError(error, 'Não foi possível atualizar o contato.')
  return data
}

export async function deleteContactWithClient(supabase: SupabaseClient<Database>, contactId: string) {
  const { data, error } = await supabase.from('contacts').delete().eq('id', contactId).select()
  if (error) throw new Error('Não foi possível excluir o contato.')
  if (!data || data.length === 0) throw new Error('Contato não encontrado.')
}
