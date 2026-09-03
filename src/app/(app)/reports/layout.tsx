import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { listTeamsWithClient } from '@/server/teams'
import { resolveViewerMembership } from '@/server/reports/viewer'
import { listFavoriteEntityIdsWithClient } from '@/server/favorites'
import { isOrgWideReportRole } from '@/lib/reports/shared'
import { ReportFilters } from '@/components/reports/report-filters'
import { ReportTabs } from '@/components/reports/report-tabs'

type Option = { id: string; name: string }

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const { organizationId, role } = await resolveViewerMembership(supabase, user!.id)
  const orgWide = isOrgWideReportRole(role)

  let sellers: Option[] = []
  let teams: Option[] = []
  let pipelines: Option[] = []

  if (orgWide) {
    const [{ data: memberRows }, teamList, { data: pipelineRows }] = await Promise.all([
      supabase
        .from('memberships')
        .select('user_id, profiles(full_name, email)')
        .eq('organization_id', organizationId),
      listTeamsWithClient(supabase, organizationId),
      supabase
        .from('pipelines')
        .select('id, name')
        .eq('organization_id', organizationId)
        .order('created_at'),
    ])

    sellers = (memberRows ?? []).map((m) => {
      const profile = m.profiles as { full_name: string | null; email: string | null } | null
      return { id: m.user_id, name: profile?.full_name ?? profile?.email ?? 'Sem nome' }
    })
    teams = teamList.map((t) => ({ id: t.id, name: t.name }))
    pipelines = (pipelineRows ?? []).map((p) => ({ id: p.id, name: p.name }))
  }

  const favoriteReportHrefs = await listFavoriteEntityIdsWithClient(supabase, organizationId, user!.id, 'report')

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-gray-900">Relatórios</h1>
      <Suspense fallback={null}>
        <ReportFilters role={role} sellers={sellers} teams={teams} pipelines={pipelines} />
        <ReportTabs organizationId={organizationId} userId={user!.id} favoriteHrefs={favoriteReportHrefs} />
      </Suspense>
      <div>{children}</div>
    </div>
  )
}
