import { createClient } from '@/lib/supabase/server'
import { listFavoriteEntityIdsWithClient } from '@/server/favorites'
import { loadPipelineBoardWithClient } from '@/server/pipeline-board'
import { loadDealDetailWithClient } from '@/server/deal-detail'
import { loadDealConversationsWithClient } from '@/server/deal-conversations'
import { PipelineBoardClient } from './pipeline-board-client'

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
    return <p className="text-sm text-texto-suave">Nenhum pipeline configurado ainda.</p>
  }

  const favoritePipelineId = favoritePipelineIds.find((id) => pipelines.some((p) => p.id === id)) ?? null
  const selectedPipelineId = params.pipeline && pipelines.some((p) => p.id === params.pipeline)
    ? params.pipeline
    : (favoritePipelineId ?? pipelines[0].id)

  const board = await loadPipelineBoardWithClient(supabase, { organizationId, pipelineId: selectedPipelineId })

  const { data: lossReasons } = await supabase
    .from('loss_reasons').select('id, label').eq('organization_id', organizationId).order('label')

  // `?negocio=` com um id que a RLS não deixa ver (ou que não existe) devolve `null` aqui —
  // o painel simplesmente não abre, sem mensagem de erro: não é um estado de falha, é o
  // comportamento correto de isolamento multi-tenant.
  const dealDetail = params.negocio
    ? await loadDealDetailWithClient(supabase, params.negocio)
    : null

  // Carrega ao lado do detalhe, não dentro dele: `loadDealDetailWithClient` é reusado pela
  // página cheia do negócio (que não precisa de conversas), então a coluna da conversa busca
  // separadamente, só quando o painel lateral está de fato aberto.
  const dealConversations = dealDetail
    ? await loadDealConversationsWithClient(supabase, dealDetail.deal.contact?.id ?? null)
    : []

  return (
    <PipelineBoardClient
      organizationId={organizationId}
      currentUserId={user!.id}
      pipelines={pipelines}
      selectedPipelineId={selectedPipelineId}
      favoritePipelineId={favoritePipelineId}
      board={board}
      lossReasons={lossReasons ?? []}
      dealDetail={dealDetail}
      dealConversations={dealConversations}
    />
  )
}
