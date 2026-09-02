import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getSellersReportWithClient } from '@/server/reports/sellers'
import type { ReportRole } from '@/lib/reports/shared'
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
