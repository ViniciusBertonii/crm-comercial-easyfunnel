'use client'

import { useEffect, useRef, useState } from 'react'
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors,
  useDraggable,
  type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from '@dnd-kit/core'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { DealCard } from './deal-card'
import { StageColumn, ClosedColumn } from './stage-column'
import { useOptimisticDeals } from './use-optimistic-deals'
import { formatPercent } from '@/lib/format'
import { computeStageWidths, dropIndex, sortStageDeals, type BoardDeal } from '@/lib/pipeline/board'
import type { BoardStage } from '@/server/pipeline-board'

const MIN_STAGE_WIDTH = 272
// Largura de cada coluna fechada durante o arrasto (spec: alarga de 96px para virar alvo;
// ver `ClosedColumn` em stage-column.tsx, que hardcoda os mesmos 96/200px em repouso/arrasto).
const CLOSED_COLUMN_DRAG_WIDTH = 200
const CLOSED_COLUMN_GAP = 8 // gap-2 entre as colunas fechadas
const CLOSED_COLUMNS_MARGIN = 16 // ml-4 que separa o bloco fechado das etapas abertas
// Reserva sempre o espaço da versão alargada (200px por coluna), não da versão em repouso
// (96px): se a reserva fosse a de repouso, o quadro ganharia rolagem horizontal justo no
// momento do arrasto, quando as colunas alargam e nada nas etapas abertas encolhe para
// compensar. Layout estável durante o gesto vale mais que os pixels extras em repouso.
function closedColumnsReservedWidth(closedStageCount: number): number {
  if (closedStageCount === 0) return 0
  return (
    closedStageCount * CLOSED_COLUMN_DRAG_WIDTH +
    (closedStageCount - 1) * CLOSED_COLUMN_GAP +
    CLOSED_COLUMNS_MARGIN
  )
}

type MoveResult = { ok: true; data: unknown } | { ok: false; message: string }

function DraggableCard({
  deal, now, onOpenDeal,
}: {
  deal: BoardDeal
  now: Date
  onOpenDeal: (dealId: string) => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: deal.id })
  return (
    // `setActivatorNodeRef` aponta o KeyboardSensor para este wrapper como o único
    // acionador válido do arrasto: sem ele, `activatorNode.current` fica `null` e a
    // guarda do sensor (`event.target !== activator`) é pulada, deixando o Enter que
    // sobe do <button> interno iniciar arrasto em vez de abrir o negócio.
    //
    // `role="listitem"` depois do spread de `attributes` sobrescreve o `role="button"`
    // que o dnd-kit injeta (o wrapper contém outro `<button>` — aninhamento inválido).
    // `tabIndex={-1}` tira este wrapper da ordem de tabulação: o caminho acessível para
    // mover um negócio de etapa não é o arrasto por teclado, é a régua de etapas clicável
    // do painel lateral (Task 9), operável por Tab e Enter. O arrasto continua sendo um
    // gesto de ponteiro — por isso o cartão, para quem navega por teclado, é uma coisa
    // só: um botão que abre.
    <div
      ref={(node) => {
        setNodeRef(node)
        setActivatorNodeRef(node)
      }}
      {...attributes}
      {...listeners}
      role="listitem"
      tabIndex={-1}
    >
      <DealCard deal={deal} now={now} onOpen={onOpenDeal} isDragging={isDragging} />
    </div>
  )
}

export function Board({
  stages, deals: serverDeals, lossReasons, now, onMoveDeal, onOpenDeal,
}: {
  stages: BoardStage[]
  deals: BoardDeal[]
  lossReasons: { id: string; label: string }[]
  now: Date
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => Promise<MoveResult>
  onOpenDeal: (dealId: string) => void
}) {
  const { deals, error, move, clearError } = useOptimisticDeals(serverDeals, onMoveDeal)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [overStageId, setOverStageId] = useState<string | null>(null)
  const [dragHeight, setDragHeight] = useState(120)
  const [pendingLoss, setPendingLoss] = useState<{ dealId: string; stageId: string } | null>(null)
  const [selectedReasonId, setSelectedReasonId] = useState('')
  const boardRef = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState(0)
  const closedStagesCount = stages.filter((s) => s.stageType !== 'open').length
  const closedColumnsReserved = closedColumnsReservedWidth(closedStagesCount)

  // Largura disponível para repartir entre as etapas abertas. Medida no cliente
  // porque a proporção depende do espaço real da janela.
  useEffect(() => {
    const element = boardRef.current
    if (!element) return
    const update = () => setAvailable(Math.max(0, element.clientWidth - closedColumnsReserved))
    update()
    // jsdom não tem ResizeObserver: sem ele a largura fica a do primeiro cálculo,
    // que é o bastante para os testes e para a primeira pintura no navegador.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [closedColumnsReserved])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), // clique abre, arrasto move
    useSensor(KeyboardSensor),
  )

  const openStages = stages.filter((s) => s.stageType === 'open').sort((a, b) => a.position - b.position)
  const closedStages = stages.filter((s) => s.stageType !== 'open').sort((a, b) => a.position - b.position)

  const dealsByStage = new Map<string, BoardDeal[]>()
  for (const stage of stages) dealsByStage.set(stage.id, [])
  for (const deal of deals) dealsByStage.get(deal.stageId)?.push(deal)

  const widths = computeStageWidths(
    openStages.map((s) => dealsByStage.get(s.id)!.reduce((sum, d) => sum + (d.value ?? 0), 0)),
    Math.max(available, MIN_STAGE_WIDTH * openStages.length),
    MIN_STAGE_WIDTH,
  )

  const activeDeal = activeId ? deals.find((d) => d.id === activeId) ?? null : null

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id))
    const height = event.active.rect.current.initial?.height
    if (height) setDragHeight(height)
    clearError()
  }

  function handleDragOver(event: DragOverEvent) {
    setOverStageId(event.over ? String(event.over.id) : null)
  }

  function handleDragEnd(event: DragEndEvent) {
    const dealId = String(event.active.id)
    const stageId = event.over ? String(event.over.id) : null
    setActiveId(null)
    setOverStageId(null)
    if (!stageId) return

    const deal = deals.find((d) => d.id === dealId)
    if (!deal || deal.stageId === stageId) return

    if (stages.find((s) => s.id === stageId)?.stageType === 'lost') {
      setPendingLoss({ dealId, stageId })
      setSelectedReasonId('')
      return
    }
    void move(dealId, stageId)
  }

  function confirmLoss() {
    if (!pendingLoss || !selectedReasonId) return
    void move(pendingLoss.dealId, pendingLoss.stageId, selectedReasonId)
    setPendingLoss(null)
  }

  return (
    <DndContext
      // Id fixo: sem ele o dnd-kit numera os seus ids de acessibilidade por ordem de montagem
      // (DndDescribedBy-0, -1, ...), e o número gerado no servidor não bate com o do cliente —
      // o React acusa divergência de hidratação no console. Com um id estável o texto de apoio
      // do arrasto tem o mesmo nome nos dois lados.
      id="pipeline-board"
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => { setActiveId(null); setOverStageId(null) }}
    >
      {error ? <p role="alert" className="pb-2 text-[12px] text-alerta">{error}</p> : null}

      <div ref={boardRef} className="flex items-stretch gap-0 overflow-x-auto pb-4">
        {openStages.map((stage, index) => {
          const stageDeals = dealsByStage.get(stage.id)!
          const isOver = overStageId === stage.id
          const movingHere = isOver && activeDeal !== null && activeDeal.stageId !== stage.id

          return (
            <div key={stage.id} className="flex items-stretch">
              {index > 0 ? (
                <div className="flex w-12 flex-shrink-0 items-center justify-center">
                  <span className="font-mono text-[11px] tabular-nums text-texto-apagado">
                    {formatPercent(stage.entryConversionPct)}
                  </span>
                </div>
              ) : null}

              <StageColumn
                stage={{
                  ...stage,
                  openValue: stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0),
                  openCount: stageDeals.length,
                  // Valor e contagem são recalculados aqui porque o movimento otimista os muda
                  // na hora (arrastar um cartão já soma/subtrai visualmente). A média de dias
                  // não: ela depende de `stage_entered_at`, que só o servidor conhece, então só
                  // se altera quando os dados novos chegam. Enquanto isso, se a contagem
                  // recalculada zerar (o único negócio da coluna acabou de ser arrastado para
                  // fora), mostrar a média antiga junto com "0 negócios" é uma contradição —
                  // melhor omitir (a coluna já sabe tratar `null`) do que exibir um número que
                  // não descreve nenhum negócio presente.
                  avgDaysInStage: stageDeals.length > 0 ? stage.avgDaysInStage : null,
                }}
                deals={stageDeals}
                width={widths[index] ?? MIN_STAGE_WIDTH}
                isOver={isOver}
                dropAt={
                  movingHere
                    ? dropIndex(sortStageDeals(stageDeals).filter((d) => d.id !== activeDeal.id), activeDeal)
                    : null
                }
                dropHeight={dragHeight}
                previewValue={
                  movingHere
                    ? stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0) + (activeDeal.value ?? 0)
                    : null
                }
                renderCard={(deal) => <DraggableCard deal={deal} now={now} onOpenDeal={onOpenDeal} />}
              />
            </div>
          )
        })}

        <div className="ml-4 flex flex-shrink-0 items-stretch gap-2">
          {closedStages.map((stage) => (
            <ClosedColumn
              key={stage.id}
              stage={stage}
              isDragging={activeId !== null}
              isOver={overStageId === stage.id}
            />
          ))}
        </div>
      </div>

      {/* Única sombra permitida no quadro (A.2.1): o cartão levantado. */}
      <DragOverlay>
        {activeDeal ? (
          <div className="shadow-lg">
            <DealCard deal={activeDeal} now={now} onOpen={() => {}} />
          </div>
        ) : null}
      </DragOverlay>

      <Dialog open={pendingLoss !== null} onOpenChange={(open) => !open && setPendingLoss(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Motivo da perda</DialogTitle>
          </DialogHeader>
          <select
            aria-label="Motivo da perda"
            value={selectedReasonId}
            onChange={(e) => setSelectedReasonId(e.target.value)}
            className="w-full rounded-sm border border-linha bg-superficie px-3 py-1.5 text-sm text-texto"
          >
            <option value="">Selecione...</option>
            {lossReasons.map((reason) => <option key={reason.id} value={reason.id}>{reason.label}</option>)}
          </select>
          <DialogFooter>
            <button
              type="button"
              disabled={!selectedReasonId}
              onClick={confirmLoss}
              className="rounded-sm bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
            >
              Confirmar perda
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DndContext>
  )
}
