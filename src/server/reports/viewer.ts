import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportRole } from '@/lib/reports/shared'
import { fetchAllRows } from '@/server/reports/pagination'

/**
 * Membership do viewer usada por toda página sob `/reports/*` e `/goals` (Fase 8.2
 * — Item 2). Extraído do bloco idêntico que se repetia em 8 Server Components —
 * mesmo comportamento de antes: a primeira membership por `created_at` quando o
 * usuário pertence a mais de uma organização.
 */
export async function resolveViewerMembership(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<{ organizationId: string; role: ReportRole }> {
  const { data: membership } = await supabase
    .from('memberships')
    .select('organization_id, role')
    .eq('user_id', userId)
    .order('created_at')
    .limit(1)
    .maybeSingle()

  return {
    organizationId: membership!.organization_id,
    role: membership!.role as ReportRole,
  }
}

export type SellerOption = { id: string; name: string }

/**
 * Lista de vendedores (membros da org) usada pelo filtro de `/reports` para papéis
 * org-wide (Fase 8.4 — Task 15, extraído de `reports/layout.tsx`). `.order('id')`:
 * `id` é a PK de `memberships`, garante ordem total entre páginas de `fetchAllRows`.
 */
export async function listOrgSellersWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<SellerOption[]> {
  const rows = await fetchAllRows(() =>
    supabase
      .from('memberships')
      .select('user_id, profiles(full_name, email)')
      .eq('organization_id', organizationId)
      .order('id', { ascending: true }),
  )

  return rows.map((m) => {
    const profile = m.profiles as { full_name: string | null; email: string | null } | null
    return { id: m.user_id, name: profile?.full_name ?? profile?.email ?? 'Sem nome' }
  })
}
