import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type ActivityInput = {
  type: Database['public']['Enums']['activity_type']
  occurred_at?: string
  owner_id?: string | null
  lead_id?: string | null
  contact_id?: string | null
  company_id?: string | null
  deal_id?: string | null
  result?: string
  observations?: string
}

export async function createActivityWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: ActivityInput
) {
  const { data, error } = await supabase
    .from('activities')
    .insert({ organization_id: organizationId, occurred_at: input.occurred_at ?? new Date().toISOString(), ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível registrar a atividade.')
  return data
}
