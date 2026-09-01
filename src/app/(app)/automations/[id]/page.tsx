import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAutomationWithClient, listAutomationRunsWithClient } from '@/server/automations'
import { AutomationDetailClient } from '@/components/automations/automation-detail-client'

export default async function AutomationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const automation = await getAutomationWithClient(supabase, id)
  if (!automation) notFound()
  const runs = await listAutomationRunsWithClient(supabase, id)

  return <AutomationDetailClient automation={automation} initialRuns={runs} />
}
