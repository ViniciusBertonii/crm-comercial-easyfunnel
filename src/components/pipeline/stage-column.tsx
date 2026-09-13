'use client'

import { useDroppable } from '@dnd-kit/core'
import { formatCompactBRL, formatDays } from '@/lib/format'
import { sortStageDeals, type BoardDeal } from '@/lib/pipeline/board'
import type { BoardStage } from '@/server/pipeline-board'

const LABEL = 'font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado'
const NUMBER = 'font-mono tabular-nums'

export function StageColumn({
  stage, deals, width, isOver, dropAt, dropHeight, previewValue, renderCard,
}: {
  stage: BoardStage
  deals: BoardDeal[]
  width: number
  isOver: boolean
  /** Índice em que o espaço de destino aparece; `null` quando não há arrasto sobre esta etapa. */
  dropAt: number | null
  dropHeight: number
  /** Valor da etapa se o cartão arrastado for solto aqui; `null` fora do arrasto. */
  previewValue: number | null
  renderCard: (deal: BoardDeal) => React.ReactNode
}) {
  const { setNodeRef } = useDroppable({ id: stage.id })
  const ordered = sortStageDeals(deals)

  const cards: React.ReactNode[] = []
  ordered.forEach((deal, index) => {
    if (dropAt === index) cards.push(<DropSpace key="drop" height={dropHeight} />)
    cards.push(<div key={deal.id}>{renderCard(deal)}</div>)
  })
  if (dropAt !== null && dropAt >= ordered.length) cards.push(<DropSpace key="drop" height={dropHeight} />)

  return (
    <div style={{ width }} className="flex flex-shrink-0 flex-col">
      <div className="flex items-baseline justify-between gap-2 border-b border-linha-forte pb-2">
        <h3 className="text-[13px] font-bold text-texto-forte">{stage.name}</h3>
        <span className={`${NUMBER} text-[12px] text-texto`}>
          {previewValue !== null ? (
            <>
              <span className="text-texto-apagado line-through">{formatCompactBRL(stage.openValue)}</span>
              {' → '}
              <span className="text-destaque">{formatCompactBRL(previewValue)}</span>
            </>
          ) : (
            formatCompactBRL(stage.openValue)
          )}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2 pb-2 pt-1">
        <span className={`${NUMBER} text-[11px] text-texto-suave`}>
          {stage.openCount} {stage.openCount === 1 ? 'negócio' : 'negócios'}
        </span>
        {stage.avgDaysInStage !== null ? (
          <span className={`${NUMBER} text-[11px] text-texto-suave`}>{formatDays(stage.avgDaysInStage)} em média</span>
        ) : null}
      </div>

      <div
        ref={setNodeRef}
        role="list"
        aria-label={`Etapa ${stage.name}`}
        className={`flex min-h-32 flex-1 flex-col gap-2 border p-2 transition-colors ${
          isOver ? 'border-destaque bg-foco' : 'border-linha bg-superficie-2'
        }`}
        style={{ borderRadius: 3 }}
      >
        {cards}
        {ordered.length === 0 && dropAt === null ? (
          <p className="p-3 text-center text-[11px] text-texto-apagado">Nenhum negócio nesta etapa.</p>
        ) : null}
      </div>
    </div>
  )
}

/** Espaço de destino tracejado, na posição exata em que o cartão vai ficar (spec C.3). */
function DropSpace({ height }: { height: number }) {
  return (
    <div
      aria-hidden="true"
      data-espaco-destino="true"
      style={{ height, borderRadius: 3 }}
      className="border border-dashed border-destaque"
    />
  )
}

/** Coluna estreita de Ganho/Perdido, que alarga durante o arrasto para virar alvo. */
export function ClosedColumn({
  stage, isDragging, isOver,
}: {
  stage: BoardStage
  isDragging: boolean
  isOver: boolean
}) {
  const { setNodeRef } = useDroppable({ id: stage.id })
  return (
    <div
      ref={setNodeRef}
      role="list"
      aria-label={`Etapa ${stage.name}`}
      style={{ width: isDragging ? 200 : 96, borderRadius: 3 }}
      className={`flex flex-shrink-0 flex-col items-center justify-center gap-2 border p-3 transition-all ${
        isOver ? 'border-destaque bg-foco' : 'border-linha bg-superficie-2'
      }`}
    >
      <span className={LABEL}>{stage.name}</span>
      <span className={`${NUMBER} text-[13px] font-bold text-texto-forte`}>
        {formatCompactBRL(stage.closedThisMonth)}
      </span>
      <span className={LABEL}>no mês</span>
    </div>
  )
}
