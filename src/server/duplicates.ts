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
  const seen = new Set<string>()

  for (const [table, type] of [['leads', 'lead'], ['contacts', 'contact']] as const) {
    const queries: Array<ReturnType<typeof supabase.from>> = []
    if (criteria.email) {
      queries.push(
        supabase.from(table).select('id, name').eq('organization_id', organizationId).eq('email', criteria.email)
      )
    }
    if (criteria.phone) {
      queries.push(
        supabase.from(table).select('id, name').eq('organization_id', organizationId).eq('phone', criteria.phone)
      )
    }

    for (const query of queries) {
      const { data, error } = await query
      if (error) throw new Error(`Não foi possível checar duplicidade em ${table}.`)
      for (const row of (data ?? []) as { id: string; name: string }[]) {
        const key = `${type}:${row.id}`
        if (seen.has(key)) continue
        seen.add(key)
        matches.push({ type, id: row.id, name: row.name })
      }
    }
  }

  return matches
}
