import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAutomationWithClient, listAutomationRunsWithClient } from '@/server/automations'
import { listTeamsWithClient } from '@/server/teams'
import { AutomationDetailClient } from '@/components/automations/automation-detail-client'

export default async function AutomationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const automation = await getAutomationWithClient(supabase, id)
  if (!automation) notFound()
  const [runs, teams] = await Promise.all([
    listAutomationRunsWithClient(supabase, id),
    listTeamsWithClient(supabase, automation.organization_id),
  ])

  return (
    <AutomationDetailClient
      automation={automation} initialRuns={runs}
      teams={teams.map((t) => ({ id: t.id, name: t.name }))}
    />
  )
}
