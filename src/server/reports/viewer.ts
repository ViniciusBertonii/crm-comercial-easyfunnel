import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportRole } from '@/lib/reports/shared'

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
