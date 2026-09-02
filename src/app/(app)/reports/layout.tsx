import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { listTeamsWithClient } from '@/server/teams'
import type { ReportRole } from '@/lib/reports/shared'
import { ReportFilters } from '@/components/reports/report-filters'
import { ReportTabs } from '@/components/reports/report-tabs'

const ORG_WIDE_ROLES: ReportRole[] = ['admin', 'gestor', 'visualizador']

type Option = { id: string; name: string }

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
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
  const orgWide = ORG_WIDE_ROLES.includes(role)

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

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold text-gray-900">Relatórios</h1>
      <Suspense fallback={null}>
        <ReportFilters role={role} sellers={sellers} teams={teams} pipelines={pipelines} />
        <ReportTabs />
      </Suspense>
      <div>{children}</div>
    </div>
  )
}
