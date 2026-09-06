import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getPipelineReportWithClient } from '@/server/reports/pipeline'
import { resolveViewerMembership } from '@/server/reports/viewer'
import { EmptyReport } from '@/components/reports/empty-report'
import { PipelineView } from '@/components/reports/pipeline/pipeline-view'

export default async function PipelineReportPage({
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

  const result = await getPipelineReportWithClient(supabase, filters, organizationId)

  const everythingEmpty =
    result.stages.length === 0 ||
    result.stages.every((stage) => stage.dealCount === 0 && stage.totalValue === 0)

  if (everythingEmpty) {
    return (
      <EmptyReport
        title="Pipeline vazio"
        description="Nenhum negócio aberto nas etapas do pipeline selecionado. Confirme que há um pipeline configurado e negócios em aberto, ou ajuste os filtros de dono acima."
      />
    )
  }

  return <PipelineView result={result} />
}
