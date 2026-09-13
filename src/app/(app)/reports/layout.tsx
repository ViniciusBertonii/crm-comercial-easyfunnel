import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { listTeamsWithClient } from '@/server/teams'
import { resolveViewerMembership, listOrgSellersWithClient } from '@/server/reports/viewer'
import { listFavoriteEntityIdsWithClient } from '@/server/favorites'
import { isOrgWideReportRole } from '@/lib/reports/shared'
import { resolveViewerVisibilityScopeWithClient } from '@/server/permissions'
import { ReportFilters } from '@/components/reports/report-filters'
import { ReportTabs } from '@/components/reports/report-tabs'

type Option = { id: string; name: string }

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { organizationId, role } = await resolveViewerMembership(supabase, user!.id)
  // Mesma composição de `resolveReportFilters`: teto por papel, que §39 só pode estreitar.
  const orgWide =
    isOrgWideReportRole(role) &&
    (await resolveViewerVisibilityScopeWithClient(supabase, organizationId, role)) === 'all'

  let sellers: Option[] = []
  let teams: Option[] = []
  let pipelines: Option[] = []

  if (orgWide) {
    const [memberOptions, teamList, { data: pipelineRows }] = await Promise.all([
      listOrgSellersWithClient(supabase, organizationId),
      listTeamsWithClient(supabase, organizationId),
      supabase
        .from('pipelines')
        .select('id, name')
        .eq('organization_id', organizationId)
        .order('created_at'),
    ])

    sellers = memberOptions
    teams = teamList.map((t) => ({ id: t.id, name: t.name }))
    pipelines = (pipelineRows ?? []).map((p) => ({ id: p.id, name: p.name }))
  }

  const favoriteReportHrefs = await listFavoriteEntityIdsWithClient(supabase, organizationId, user!.id, 'report')

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-texto-forte">Relatórios</h1>
      <Suspense fallback={null}>
        <ReportFilters orgWide={orgWide} sellers={sellers} teams={teams} pipelines={pipelines} />
        <ReportTabs organizationId={organizationId} userId={user!.id} favoriteHrefs={favoriteReportHrefs} />
      </Suspense>
      <div>{children}</div>
    </div>
  )
}
