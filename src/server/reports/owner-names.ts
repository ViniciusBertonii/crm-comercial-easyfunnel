import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters } from '@/lib/reports/shared'
import { fetchAllRows } from '@/server/reports/pagination'

/**
 * `memberships` join `profiles` da org → `Record<userId, full_name ?? email>`, restrito a
 * `filters.ownerIds` quando presente (filtro de dono/equipe/papel vendedor-sdr), senão cobre
 * todos os membros da org. Extraído (Fase 8.4 — Task 15) da cópia idêntica que se repetia em
 * `forecast.ts`, `sellers.ts` e `losses.ts` — os três relatórios agora importam esta função em
 * vez de manter três implementações em paralelo.
 *
 * `.order('id')` (Task 14): `id` é a PK de `memberships`, então garante ordem total entre
 * páginas de `fetchAllRows`.
 */
export async function fetchOwnerNames(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<Record<string, string>> {
  const data = await fetchAllRows(() => {
    let query = supabase
      .from('memberships')
      .select('user_id, profiles(full_name, email)')
      .eq('organization_id', organizationId)
      .order('id', { ascending: true })
    if (filters.ownerIds) query = query.in('user_id', filters.ownerIds)
    return query
  })

  const names: Record<string, string> = {}
  for (const row of data) {
    const profile = row.profiles as { full_name: string | null; email: string | null } | null
    const label = profile?.full_name ?? profile?.email
    if (label) names[row.user_id] = label
  }
  return names
}
