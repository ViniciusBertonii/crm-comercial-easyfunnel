import { createClient } from '@/lib/supabase/server'
import { resolveReportFilters } from '@/server/reports/filters'
import { getLossesReportWithClient } from '@/server/reports/losses'
import { resolveViewerMembership } from '@/server/reports/viewer'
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

  const { organizationId, role } = await resolveViewerMembership(supabase, user!.id)

  const filters = await resolveReportFilters(supabase, await searchParams, {
    viewerId: user!.id,
    role,
    organizationId,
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
