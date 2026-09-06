import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getFunnelReportWithClient } from '@/server/reports/funnel'
import { resolveViewerMembership } from '@/server/reports/viewer'
import { EmptyReport } from '@/components/reports/empty-report'
import { FunnelView } from '@/components/reports/funnel/funnel-view'

export default async function FunnelReportPage({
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

  const result = await getFunnelReportWithClient(supabase, filters, organizationId)

  const everythingZero = result.steps.length === 0 || result.steps.every((step) => step.count === 0)

  if (everythingZero) {
    return (
      <EmptyReport
        title="Sem movimentação de etapas no período"
        description="Nenhum negócio entrou nas etapas do funil no período e nos filtros selecionados. Ajuste o período acima ou confirme que há um pipeline configurado."
      />
    )
  }

  return <FunnelView result={result} />
}
