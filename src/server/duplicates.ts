import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type DuplicateMatch = { type: 'lead' | 'contact'; id: string; name: string }

export async function findDuplicatesWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  criteria: { email?: string; phone?: string }
): Promise<DuplicateMatch[]> {
  if (!criteria.email && !criteria.phone) return []

  const matches: DuplicateMatch[] = []

  for (const [table, type] of [['leads', 'lead'], ['contacts', 'contact']] as const) {
    let query = supabase.from(table).select('id, name, email, phone').eq('organization_id', organizationId)
    if (criteria.email && criteria.phone) {
      query = query.or(`email.eq.${criteria.email},phone.eq.${criteria.phone}`)
    } else if (criteria.email) {
      query = query.eq('email', criteria.email)
    } else if (criteria.phone) {
      query = query.eq('phone', criteria.phone)
    }
    const { data } = await query
    for (const row of data ?? []) {
      matches.push({ type, id: row.id, name: row.name })
    }
  }

  return matches
}
