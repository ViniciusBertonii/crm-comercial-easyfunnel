import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getLossesReportWithClient } from '@/server/reports/losses'
import type { ReportRole } from '@/lib/reports/shared'
import { EmptyReport } from '@/components/reports/empty-report'
import { LossesView } from '@/components/reports/losses/losses-view'

export default async function LossesReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships')
    .select('organization_id, role')
    .eq('user_id', user!.id)
    .order('created_at')
    .limit(1)
    .maybeSingle()

  const organizationId = membership!.organization_id
  const role = membership!.role as ReportRole

  const filters = await resolveReportFilters(supabase, await searchParams, {
    viewerId: user!.id,
    role,
  })

  const result = await getLossesReportWithClient(supabase, filters, organizationId)

  if (result.rows.length === 0) {
    return (
      <EmptyReport
        title="Nenhuma perda no período"
        description="Nenhum negócio foi movido para uma etapa de perda no período selecionado. Ajuste os filtros acima ou confirme que os negócios perdidos têm um motivo registrado."
      />
    )
  }

  return <LossesView result={result} />
}
