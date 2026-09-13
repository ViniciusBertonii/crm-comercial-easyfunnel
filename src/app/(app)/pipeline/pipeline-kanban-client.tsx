'use client'

import { useState, useTransition } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { KanbanBoard, type KanbanStage, type KanbanDeal, type LossReason } from '@/components/kanban/kanban-board'
import { moveDealToStage } from '@/server/deals.actions'
import { toggleFavorite } from '@/server/favorites.actions'

export function PipelineKanbanClient({
  organizationId, currentUserId, pipelines, selectedPipelineId, favoritePipelineId, stages, deals, lossReasons,
}: {
  organizationId: string
  currentUserId: string
  pipelines: { id: string; name: string }[]
  selectedPipelineId: string | null
  favoritePipelineId: string | null
  stages: KanbanStage[]
  deals: KanbanDeal[]
  lossReasons: LossReason[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [actionError, setActionError] = useState('')
  const [, startTransition] = useTransition()

  const isFavoritePipeline = favoritePipelineId === selectedPipelineId

  function handleSelectPipeline(pipelineId: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('pipeline', pipelineId)
    router.push(`${pathname}?${params.toString()}`)
  }

  function handleToggleFavorite() {
    if (!selectedPipelineId) return
    startTransition(async () => {
      // When marking as favorite, clear any previous favorite first
      if (!isFavoritePipeline && favoritePipelineId) {
        const clearResult = await toggleFavorite(organizationId, currentUserId, 'pipeline', favoritePipelineId, false)
        if (!clearResult.ok) { setActionError(clearResult.message); return }
      }

      const result = await toggleFavorite(organizationId, currentUserId, 'pipeline', selectedPipelineId, !isFavoritePipeline)
      if (!result.ok) { setActionError(result.message); return }
      setActionError('')
      router.refresh()
    })
  }

  async function handleMoveDeal(dealId: string, stageId: string, lossReasonId?: string) {
    const result = await moveDealToStage(dealId, stageId, lossReasonId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  if (pipelines.length === 0) {
    return <p className="text-sm text-texto-suave">Nenhum pipeline configurado ainda.</p>
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-texto-forte">Pipeline</h1>
        <div className="flex items-center gap-2">
          <select
            aria-label="Selecionar pipeline"
            value={selectedPipelineId ?? ''}
            onChange={(e) => handleSelectPipeline(e.target.value)}
            className="rounded-md border border-linha px-3 py-1.5 text-sm"
          >
            {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button
            type="button"
            aria-label={isFavoritePipeline ? 'Remover como pipeline padrão' : 'Definir como pipeline padrão'}
            aria-pressed={isFavoritePipeline}
            onClick={handleToggleFavorite}
            className={isFavoritePipeline ? 'text-destaque' : 'text-texto-apagado hover:text-texto-suave'}
          >
            ★
          </button>
        </div>
      </div>
      {actionError && <p className="text-xs text-alerta">{actionError}</p>}
      <KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={handleMoveDeal} />
    </div>
  )
}
