import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { EntityType } from './entity-tables'

type FieldType = Database['public']['Enums']['custom_field_type']

export type CustomFieldDefinitionInput = {
  entity_type: EntityType
  name: string
  field_type: FieldType
  options?: { value: string; label: string }[]
  required?: boolean
  position?: number
}

export async function createCustomFieldDefinitionWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: CustomFieldDefinitionInput
) {
  const { data, error } = await supabase
    .from('custom_field_definitions')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar o campo personalizado.')
  return data
}

export async function listCustomFieldDefinitionsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  entityType: EntityType
) {
  const { data, error } = await supabase
    .from('custom_field_definitions')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('entity_type', entityType)
    .order('position')

  if (error) throw new Error('Não foi possível carregar os campos personalizados.')
  return data
}

export async function upsertCustomFieldValueWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  definitionId: string,
  recordId: string,
  value: unknown
) {
  const { error } = await supabase
    .from('custom_field_values')
    .upsert(
      { organization_id: organizationId, definition_id: definitionId, record_id: recordId, value: value as never },
      { onConflict: 'definition_id,record_id' }
    )

  if (error) throw new Error('Valor inválido para este campo personalizado.')
}

/**
 * Remove a linha de valor de um campo personalizado. É assim que "limpar" um campo funciona:
 * `custom_field_values.value` é `not null` e o trigger de validação exige um jsonb do tipo certo
 * (número para number/currency, opção válida para select), então gravar `null`/`''` seria
 * rejeitado. Apagar a linha é a representação correta de "sem valor". Limpar um campo que nunca
 * teve valor é um no-op silencioso, não um erro — ao contrário de `deleteNoteWithClient`, aqui
 * zero linhas afetadas é o caso normal.
 */
export async function deleteCustomFieldValueWithClient(
  supabase: SupabaseClient<Database>,
  definitionId: string,
  recordId: string
) {
  const { error } = await supabase
    .from('custom_field_values')
    .delete()
    .eq('definition_id', definitionId)
    .eq('record_id', recordId)

  if (error) throw new Error('Não foi possível limpar o campo personalizado.')
}

export async function listCustomFieldValuesWithClient(supabase: SupabaseClient<Database>, recordId: string) {
  const { data, error } = await supabase.from('custom_field_values').select('*').eq('record_id', recordId)
  if (error) throw new Error('Não foi possível carregar os valores dos campos personalizados.')
  return data
}
