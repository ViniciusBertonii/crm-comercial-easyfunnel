import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getPipelineReportWithClient } from '@/server/reports/pipeline'
import type { ReportRole } from '@/lib/reports/shared'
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
