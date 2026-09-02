import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getSourcesReportWithClient } from '@/server/reports/sources'
import type { ReportRole } from '@/lib/reports/shared'
import { EmptyReport } from '@/components/reports/empty-report'
import { SourcesView } from '@/components/reports/sources/sources-view'

export default async function SourcesReportPage({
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

  const result = await getSourcesReportWithClient(supabase, filters, organizationId)

  if (result.rows.length === 0) {
    return (
      <EmptyReport
        title="Sem dados de origem no período"
        description="Nenhum lead ou negócio com origem registrada no período selecionado. Ajuste os filtros acima ou confirme que os leads e negócios estão marcados com a origem."
      />
    )
  }

  return <SourcesView result={result} />
}
