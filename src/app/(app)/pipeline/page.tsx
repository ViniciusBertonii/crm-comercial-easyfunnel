import { createClient } from '@/lib/supabase/server'
import { listFavoriteEntityIdsWithClient } from '@/server/favorites'
import { PipelineKanbanClient } from './pipeline-kanban-client'

export default async function PipelinePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const favoritePipelineIds = await listFavoriteEntityIdsWithClient(supabase, organizationId, user!.id, 'pipeline')

  const { data: pipelines, error: pipelinesError } = await supabase
    .from('pipelines').select('id, name').eq('organization_id', organizationId).order('created_at')
  if (pipelinesError) throw pipelinesError

  if (!pipelines || pipelines.length === 0) {
    return (
      <PipelineKanbanClient
        organizationId={organizationId} currentUserId={user!.id} pipelines={[]} selectedPipelineId={null}
        isFavoritePipeline={false} stages={[]} deals={[]} lossReasons={[]}
      />
    )
  }

  const favoritePipelineId = favoritePipelineIds.find((id) => pipelines.some((p) => p.id === id)) ?? null
  const selectedPipelineId = params.pipeline && pipelines.some((p) => p.id === params.pipeline)
    ? params.pipeline!
    : (favoritePipelineId ?? pipelines[0].id)

  const { data: stages, error: stagesError } = await supabase
    .from('pipeline_stages').select('*').eq('pipeline_id', selectedPipelineId).order('position')
  if (stagesError) throw stagesError

  const { data: dealsRaw, error: dealsError } = await supabase
    .from('deals')
    .select('*, contacts(name), companies(name), profiles(full_name, email), deal_tags(tags(id, name, color))')
    .eq('pipeline_id', selectedPipelineId)
  if (dealsError) throw dealsError

  const deals = (dealsRaw ?? []).map((deal) => {
    const owner = deal.profiles as { full_name: string | null; email: string } | null
    return {
      id: deal.id,
      title: deal.title,
      stage_id: deal.stage_id,
      value: deal.value,
      contact_name: (deal.contacts as { name: string } | null)?.name ?? null,
      company_name: (deal.companies as { name: string } | null)?.name ?? null,
      owner_name: owner ? owner.full_name ?? owner.email : null,
      expected_close_date: deal.expected_close_date,
      tags: (deal.deal_tags ?? []).map((dt: { tags: { id: string; name: string; color: string } }) => dt.tags),
    }
  })

  const { data: lossReasons } = await supabase
    .from('loss_reasons').select('id, label').eq('organization_id', organizationId).order('label')

  return (
    <PipelineKanbanClient
      organizationId={organizationId}
      currentUserId={user!.id}
      pipelines={pipelines}
      selectedPipelineId={selectedPipelineId}
      isFavoritePipeline={favoritePipelineId === selectedPipelineId}
      stages={stages ?? []}
      deals={deals}
      lossReasons={lossReasons ?? []}
    />
  )
}
