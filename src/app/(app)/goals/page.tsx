import { createClient } from '@/lib/supabase/server'
import { listGoalsForViewerWithClient, computeGoalProgressWithClient } from '@/server/goals'
import { listTeamsWithClient } from '@/server/teams'
import { getLocalDateISO } from '@/lib/dates'
import type { ReportRole } from '@/lib/reports/shared'
import { GoalsClient, type GoalWithProgress } from '@/components/goals/goals-client'

export default async function GoalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const openNew = params.new === '1'

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships')
    .select('organization_id, role')
    .eq('user_id', user!.id)
    .order('created_at')
    .limit(1)
    .maybeSingle()

  const organizationId = membership!.organization_id
  const role = membership!.role as ReportRole

  const goalRows = await listGoalsForViewerWithClient(supabase, {
    organizationId,
    viewerId: user!.id,
    role,
  })

  const withProgress: GoalWithProgress[] = await Promise.all(
    goalRows.map(async (goal) => ({
      goal,
      progress: await computeGoalProgressWithClient(supabase, goal),
    })),
  )

  const today = getLocalDateISO()
  withProgress.sort((a, b) => {
    const aEnded = a.goal.periodEnd < today
    const bEnded = b.goal.periodEnd < today
    if (aEnded !== bEnded) return aEnded ? 1 : -1
    return a.goal.periodEnd.localeCompare(b.goal.periodEnd)
  })

  const teams = await listTeamsWithClient(supabase, organizationId)

  const { data: memberRows } = await supabase
    .from('memberships')
    .select('user_id, profiles(full_name, email)')
    .eq('organization_id', organizationId)
  const orgMembers = (memberRows ?? []).map((m) => {
    const profile = m.profiles as { full_name: string | null; email: string | null } | null
    return { userId: m.user_id, name: profile?.full_name ?? profile?.email ?? null }
  })

  return (
    <GoalsClient
      organizationId={organizationId}
      role={role}
      goals={withProgress}
      teams={teams.map((t) => ({ id: t.id, name: t.name }))}
      orgMembers={orgMembers}
      openNew={openNew}
    />
  )
}
