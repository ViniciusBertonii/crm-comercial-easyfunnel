'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createCustomFieldDefinitionWithClient,
  upsertCustomFieldValueWithClient,
  deleteCustomFieldValueWithClient,
} from './custom-fields'
import type { CustomFieldDefinitionInput } from './custom-fields'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type CustomFieldDefinition = Database['public']['Tables']['custom_field_definitions']['Row']

export async function createCustomFieldDefinition(
  organizationId: string,
  input: CustomFieldDefinitionInput
): Promise<ActionResult<CustomFieldDefinition>> {
  try {
    const supabase = await createClient()
    const data = await createCustomFieldDefinitionWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function upsertCustomFieldValue(
  organizationId: string,
  definitionId: string,
  recordId: string,
  value: unknown
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await upsertCustomFieldValueWithClient(supabase, organizationId, definitionId, recordId, value)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteCustomFieldValue(
  definitionId: string,
  recordId: string
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteCustomFieldValueWithClient(supabase, definitionId, recordId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
