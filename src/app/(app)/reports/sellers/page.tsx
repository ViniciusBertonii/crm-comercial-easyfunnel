import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getSellersReportWithClient } from '@/server/reports/sellers'
import { resolveViewerMembership } from '@/server/reports/viewer'
import { EmptyReport } from '@/components/reports/empty-report'
import { SellersView } from '@/components/reports/sellers/sellers-view'

export default async function SellersReportPage({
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

  const result = await getSellersReportWithClient(supabase, filters, organizationId)

  const everythingEmpty =
    result.rows.length === 0 ||
    result.rows.every(
      (row) =>
        row.opportunities === 0 &&
        row.pipelineValue === 0 &&
        row.sales === 0 &&
        row.activities === 0 &&
        row.losses === 0,
    )

  if (everythingEmpty) {
    return (
      <EmptyReport
        title="Sem dados de vendedores no período"
        description="Nenhum negócio aberto, venda, perda ou atividade registrada para os vendedores no período selecionado. Ajuste os filtros acima ou confirme que há movimentação no CRM."
      />
    )
  }

  return <SellersView result={result} />
}
