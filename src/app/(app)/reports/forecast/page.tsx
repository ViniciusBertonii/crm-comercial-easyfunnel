import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getForecastReportWithClient } from '@/server/reports/forecast'
import type { ReportRole } from '@/lib/reports/shared'
import { EmptyReport } from '@/components/reports/empty-report'
import { ForecastView } from '@/components/reports/forecast/forecast-view'

export default async function ForecastReportPage({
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

  const result = await getForecastReportWithClient(supabase, filters, organizationId)

  if (
    result.totals.pipelineTotal === 0 &&
    result.totals.closed === 0 &&
    result.byMonth.length === 0
  ) {
    return (
      <EmptyReport
        title="Sem forecast no período"
        description="Nenhum negócio aberto no pipeline e nenhum negócio ganho no período selecionado. Ajuste os filtros acima ou confirme que há negócios em aberto."
      />
    )
  }

  return <ForecastView result={result} />
}
