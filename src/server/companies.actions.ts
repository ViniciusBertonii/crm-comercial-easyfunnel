'use server'

import { createClient } from '@/lib/supabase/server'
import { createCompanyWithClient, updateCompanyWithClient, deleteCompanyWithClient } from './companies'
import type { CompanyInput } from './companies'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Company = Database['public']['Tables']['companies']['Row']

export async function createCompany(organizationId: string, input: CompanyInput): Promise<ActionResult<Company>> {
  try {
    const supabase = await createClient()
    const data = await createCompanyWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateCompany(companyId: string, input: Partial<CompanyInput>): Promise<ActionResult<Company>> {
  try {
    const supabase = await createClient()
    const data = await updateCompanyWithClient(supabase, companyId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteCompany(companyId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteCompanyWithClient(supabase, companyId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
