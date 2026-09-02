import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getDashboardReportWithClient } from '@/server/reports/dashboard'
import type { ReportRole } from '@/lib/reports/shared'
import { EmptyReport } from '@/components/reports/empty-report'
import { DashboardView } from '@/components/reports/dashboard/dashboard-view'

export default async function ReportsPage({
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

  const result = await getDashboardReportWithClient(supabase, filters, organizationId)

  const everythingZero =
    Object.values(result.kpis).every((v) => v === 0) &&
    result.revenueSeries.reduce((sum, point) => sum + point.value, 0) === 0

  if (everythingZero) {
    return (
      <EmptyReport
        title="Sem dados no período"
        description="Não há negócios nem atividades no período e nos filtros selecionados. Ajuste o período acima para ver os indicadores."
      />
    )
  }

  return <DashboardView result={result} filters={filters} />
}
