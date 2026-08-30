'use server'

import { createClient } from '@/lib/supabase/server'
import { createContactWithClient, updateContactWithClient, deleteContactWithClient } from './contacts'
import type { ContactInput } from './contacts'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Contact = Database['public']['Tables']['contacts']['Row']

export async function createContact(organizationId: string, input: ContactInput): Promise<ActionResult<Contact>> {
  try {
    const supabase = await createClient()
    const data = await createContactWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateContact(contactId: string, input: Partial<ContactInput>): Promise<ActionResult<Contact>> {
  try {
    const supabase = await createClient()
    const data = await updateContactWithClient(supabase, contactId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteContact(contactId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteContactWithClient(supabase, contactId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
