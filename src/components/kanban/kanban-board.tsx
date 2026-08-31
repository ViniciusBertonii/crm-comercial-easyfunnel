'use client'

import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export type KanbanStage = { id: string; name: string; position: number; stage_type: 'open' | 'won' | 'lost' }
export type KanbanDeal = {
  id: string
  title: string
  stage_id: string
  value: number | null
  contact_name: string | null
  company_name: string | null
  owner_name: string | null
  expected_close_date: string | null
  tags: { id: string; name: string; color: string }[]
}
export type LossReason = { id: string; label: string }

function formatCurrency(value: number | null): string {
  if (value === null) return ''
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function isOverdue(deal: KanbanDeal, stage: KanbanStage): boolean {
  if (stage.stage_type !== 'open' || !deal.expected_close_date) return false
  return new Date(deal.expected_close_date) < new Date(new Date().toDateString())
}

export function KanbanBoard({
  stages, deals, lossReasons, onMoveDeal,
}: {
  stages: KanbanStage[]
  deals: KanbanDeal[]
  lossReasons: LossReason[]
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => void
}) {
  const [pendingMove, setPendingMove] = useState<{ dealId: string; stageId: string } | null>(null)
  const [selectedReasonId, setSelectedReasonId] = useState('')

  const sortedStages = [...stages].sort((a, b) => a.position - b.position)

  function handleDrop(event: React.DragEvent<HTMLDivElement>, stage: KanbanStage) {
    event.preventDefault()
    const dealId = event.dataTransfer.getData('text/plain')
    if (!dealId) return
    if (stage.stage_type === 'lost') {
      setPendingMove({ dealId, stageId: stage.id })
      setSelectedReasonId('')
      return
    }
    onMoveDeal(dealId, stage.id)
  }

  function confirmLossMove() {
    if (!pendingMove || !selectedReasonId) return
    onMoveDeal(pendingMove.dealId, pendingMove.stageId, selectedReasonId)
    setPendingMove(null)
  }

  return (
    <div className="flex gap-4 overflow-x-auto pb-4">
      {sortedStages.map((stage) => {
        const stageDeals = deals.filter((d) => d.stage_id === stage.id)
        const total = stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0)
        return (
          <div
            key={stage.id}
            role="list"
            aria-label={`Coluna ${stage.name}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => handleDrop(e, stage)}
            className="w-72 flex-shrink-0 rounded-lg border border-gray-200 bg-gray-50"
          >
            <div className="border-b border-gray-200 p-3">
              <h3 className="text-sm font-semibold text-gray-900">{stage.name}</h3>
              <p className="text-xs text-gray-500">{stageDeals.length} negócios · {formatCurrency(total)}</p>
            </div>
            <div className="space-y-2 p-2">
              {stageDeals.map((deal) => {
                const overdue = isOverdue(deal, stage)
                return (
                  <div
                    key={deal.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', deal.id)}
                    className="cursor-grab space-y-1 rounded-md border border-gray-200 bg-white p-3 text-sm shadow-sm active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="font-medium text-gray-900">{deal.title}</span>
                      {overdue && <AlertTriangle aria-label="Atrasado" className="h-4 w-4 flex-shrink-0 text-danger-600" />}
                    </div>
                    {(deal.contact_name || deal.company_name) && (
                      <p className="text-xs text-gray-500">{deal.contact_name ?? deal.company_name}</p>
                    )}
                    {deal.value !== null && <p className="text-xs text-gray-700">{formatCurrency(deal.value)}</p>}
                    {deal.owner_name && <p className="text-xs text-gray-400">{deal.owner_name}</p>}
                    {deal.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {deal.tags.map((tag) => (
                          <span key={tag.id} className="rounded-full px-1.5 py-0.5 text-[10px] font-medium text-white" style={{ backgroundColor: tag.color }}>
                            {tag.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
              {stageDeals.length === 0 && (
                <p className="p-3 text-center text-xs text-gray-400">Nenhum negócio nesta etapa.</p>
              )}
            </div>
          </div>
        )
      })}

      <Dialog open={pendingMove !== null} onOpenChange={(open) => !open && setPendingMove(null)}>
        {/*
          aria-labelledby={undefined} evita que o Radix associe o texto do
          DialogTitle como nome acessível do próprio DialogContent: como o
          <select> abaixo usa aria-label="Motivo da perda" (texto idêntico ao
          título), sem essa desativação getByLabelText('Motivo da perda')
          encontraria dois elementos (o container do dialog via
          aria-labelledby E o <select> via aria-label direto).
        */}
        <DialogContent aria-labelledby={undefined}>
          <DialogHeader>
            <DialogTitle>Motivo da perda</DialogTitle>
          </DialogHeader>
          <select
            aria-label="Motivo da perda"
            value={selectedReasonId}
            onChange={(e) => setSelectedReasonId(e.target.value)}
            className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
          >
            <option value="">Selecione...</option>
            {lossReasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
          </select>
          <DialogFooter>
            <button
              type="button"
              disabled={!selectedReasonId}
              onClick={confirmLossMove}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
            >
              Confirmar perda
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
