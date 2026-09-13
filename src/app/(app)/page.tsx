// src/app/(app)/page.tsx
import { createClient } from '@/lib/supabase/server'
import { getHomeDataWithClient } from '@/server/home'
import { TodayTasksCard } from '@/components/home/today-tasks-card'
import { DealsAttentionCard } from '@/components/home/deals-attention-card'
import { RecentLeadsCard } from '@/components/home/recent-leads-card'
import { AgendaPreviewCard } from '@/components/home/agenda-preview-card'
import { PersonalSummaryCard } from '@/components/home/personal-summary-card'
import { RecentActivityCard } from '@/components/home/recent-activity-card'

export default async function HomePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id, role').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const data = await getHomeDataWithClient(supabase, organizationId, user!.id, membership!.role)

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold text-texto-forte">Central de trabalho</h1>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TodayTasksCard tasks={data.tasksToday} />
        <DealsAttentionCard deals={data.dealsNeedingAttention} />
        <RecentLeadsCard leads={data.recentLeads} />
        <AgendaPreviewCard events={data.agenda} />
        <PersonalSummaryCard stats={data.personalStats} />
        <RecentActivityCard items={data.recentActivity} />
      </div>
    </div>
  )
}
