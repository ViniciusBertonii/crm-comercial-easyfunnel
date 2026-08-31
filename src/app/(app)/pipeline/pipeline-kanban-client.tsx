'use client'

import { useState } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { KanbanBoard, type KanbanStage, type KanbanDeal, type LossReason } from '@/components/kanban/kanban-board'
import { moveDealToStage } from '@/server/deals.actions'

export function PipelineKanbanClient({
  pipelines, selectedPipelineId, stages, deals, lossReasons,
}: {
  organizationId: string
  pipelines: { id: string; name: string }[]
  selectedPipelineId: string | null
  stages: KanbanStage[]
  deals: KanbanDeal[]
  lossReasons: LossReason[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [actionError, setActionError] = useState('')

  function handleSelectPipeline(pipelineId: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.set('pipeline', pipelineId)
    router.push(`${pathname}?${params.toString()}`)
  }

  async function handleMoveDeal(dealId: string, stageId: string, lossReasonId?: string) {
    const result = await moveDealToStage(dealId, stageId, lossReasonId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  if (pipelines.length === 0) {
    return <p className="text-sm text-gray-500">Nenhum pipeline configurado ainda.</p>
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-gray-900">Pipeline</h1>
        <select
          aria-label="Selecionar pipeline"
          value={selectedPipelineId ?? ''}
          onChange={(e) => handleSelectPipeline(e.target.value)}
          className="rounded-md border border-gray-200 px-3 py-1.5 text-sm"
        >
          {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {actionError && <p className="text-xs text-danger-600">{actionError}</p>}
      <KanbanBoard stages={stages} deals={deals} lossReasons={lossReasons} onMoveDeal={handleMoveDeal} />
    </div>
  )
}
