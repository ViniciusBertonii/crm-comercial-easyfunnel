'use server'

import { createClient } from '@/lib/supabase/server'
import { createOrganizationWithClient } from './organizations'

export async function createOrganization(name: string) {
  const supabase = await createClient()
  return createOrganizationWithClient(supabase, name)
}
