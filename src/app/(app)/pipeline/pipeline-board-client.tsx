'use client'

import { useState, useTransition } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { BoardHeader } from '@/components/pipeline/board-header'
import { Board } from '@/components/pipeline/board'
import { DealDrawer } from '@/components/pipeline/deal-drawer'
import { moveDealToStage } from '@/server/deals.actions'
import { toggleFavorite } from '@/server/favorites.actions'
import type { PipelineBoardData } from '@/server/pipeline-board'
import type { DealDetail } from '@/server/deal-detail'
import type { DealConversation } from '@/server/deal-conversations'

export function PipelineBoardClient({
  organizationId, currentUserId, pipelines, selectedPipelineId, favoritePipelineId, board, lossReasons, dealDetail,
  dealConversations,
}: {
  organizationId: string
  currentUserId: string
  pipelines: { id: string; name: string }[]
  selectedPipelineId: string
  favoritePipelineId: string | null
  board: PipelineBoardData
  lossReasons: { id: string; label: string }[]
  dealDetail: DealDetail | null
  dealConversations: DealConversation[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [favoriteError, setFavoriteError] = useState('')
  const [, startTransition] = useTransition()

  const isFavoritePipeline = favoritePipelineId === selectedPipelineId

  function setParam(key: string, value: string | null) {
    const params = new URLSearchParams(searchParams.toString())
    if (value === null) params.delete(key)
    else params.set(key, value)
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  function handleSelectPipeline(pipelineId: string) {
    // Trocar de pipeline com o painel de negócio aberto não pode preservar `?negocio=`:
    // o negócio carrega normalmente (não depende do pipeline), mas o painel recebe as
    // etapas do NOVO pipeline — a régua não bate com a etapa real do negócio, e mover
    // pelo painel (inclusive Ganho/Perdido) volta com erro do servidor. Limpa os dois
    // parâmetros juntos para não deixar um painel órfão na tela.
    const params = new URLSearchParams(searchParams.toString())
    params.set('pipeline', pipelineId)
    params.delete('negocio')
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname)
  }

  function handleToggleFavorite() {
    startTransition(async () => {
      if (!isFavoritePipeline && favoritePipelineId) {
        const cleared = await toggleFavorite(organizationId, currentUserId, 'pipeline', favoritePipelineId, false)
        if (!cleared.ok) { setFavoriteError(cleared.message); return }
      }
      const result = await toggleFavorite(organizationId, currentUserId, 'pipeline', selectedPipelineId, !isFavoritePipeline)
      if (!result.ok) { setFavoriteError(result.message); return }
      setFavoriteError('')
      router.refresh()
    })
  }

  async function handleMoveDeal(dealId: string, stageId: string, lossReasonId?: string) {
    const result = await moveDealToStage(dealId, stageId, lossReasonId)
    if (result.ok) router.refresh()
    return result
  }

  return (
    <div className="flex flex-col gap-4">
      <BoardHeader
        pipelines={pipelines}
        selectedPipelineId={selectedPipelineId}
        isFavorite={isFavoritePipeline}
        indicators={board.indicators}
        onSelectPipeline={handleSelectPipeline}
        onToggleFavorite={handleToggleFavorite}
      />
      {favoriteError ? <p role="alert" className="text-[12px] text-alerta">{favoriteError}</p> : null}
      <Board
        stages={board.stages}
        deals={board.deals}
        lossReasons={lossReasons}
        now={new Date()}
        onMoveDeal={handleMoveDeal}
        onOpenDeal={(dealId) => setParam('negocio', dealId)}
      />

      {dealDetail ? (
        <DealDrawer
          detail={dealDetail}
          stages={board.stages}
          lossReasons={lossReasons}
          now={new Date()}
          onClose={() => setParam('negocio', null)}
          onMoveDeal={handleMoveDeal}
          conversations={dealConversations}
        />
      ) : null}
    </div>
  )
}
