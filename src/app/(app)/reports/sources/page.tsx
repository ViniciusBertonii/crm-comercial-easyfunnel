import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getSourcesReportWithClient } from '@/server/reports/sources'
import { resolveViewerMembership } from '@/server/reports/viewer'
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

  const { organizationId, role } = await resolveViewerMembership(supabase, user!.id)

  const filters = await resolveReportFilters(supabase, await searchParams, {
    viewerId: user!.id,
    role,
    organizationId,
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
