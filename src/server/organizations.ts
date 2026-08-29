import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database.types'

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

export async function createOrganizationWithClient(
  supabase: SupabaseClient<Database>,
  name: string
) {
  const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 7)}`

  const { data, error } = await supabase.rpc('create_organization', {
    org_name: name,
    org_slug: slug,
  })

  if (error) throw new Error('Não foi possível criar a organização.')
  return data!
}

export async function createOrganization(name: string) {
  'use server'
  const supabase = await createClient()
  return createOrganizationWithClient(supabase, name)
}
