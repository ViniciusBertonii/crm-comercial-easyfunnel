import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export async function createLossReasonWithClient(supabase: SupabaseClient<Database>, organizationId: string, label: string) {
  const { data, error } = await supabase
    .from('loss_reasons')
    .insert({ organization_id: organizationId, label })
    .select()
    .single()
  if (error) throw new Error('Não foi possível criar o motivo de perda. Verifique se o nome já não existe.')
  return data
}

export async function updateLossReasonWithClient(supabase: SupabaseClient<Database>, id: string, label: string) {
  const { data, error } = await supabase.from('loss_reasons').update({ label }).eq('id', id).select().single()
  if (error) throw new Error('Não foi possível atualizar o motivo de perda.')
  return data
}

export async function deleteLossReasonWithClient(supabase: SupabaseClient<Database>, id: string) {
  const { data, error } = await supabase.from('loss_reasons').delete().eq('id', id).select()
  if (error) throw new Error('Não foi possível excluir o motivo de perda.')
  if (!data || data.length === 0) throw new Error('Motivo de perda não encontrado.')
}

export async function listLossReasonsWithClient(supabase: SupabaseClient<Database>, organizationId: string) {
  const { data, error } = await supabase
    .from('loss_reasons').select('*').eq('organization_id', organizationId).order('label')
  if (error) throw new Error('Não foi possível carregar os motivos de perda.')
  return data
}
