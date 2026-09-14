import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loadDealDetailWithClient } from '@/server/deal-detail'
import { DealDetailClient } from './deal-detail-client'

export default async function DealDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const detail = await loadDealDetailWithClient(supabase, id)
  if (!detail) notFound()

  return (
    <DealDetailClient
      organizationId={detail.organizationId}
      deal={detail.deal as never}
      availableTags={detail.availableTags as never}
      availableCompanies={detail.availableCompanies}
      availableContacts={detail.availableContacts}
      activityLog={detail.activityLog as never}
      notes={detail.notes}
      customFieldDefinitions={detail.customFieldDefinitions as never}
      customFieldValues={detail.customFieldValues as never}
      openTasks={detail.openTasks as never}
      owners={detail.owners}
      timelineMessages={detail.timelineMessages}
    />
  )
}
