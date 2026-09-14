'use client'

import { formatBRL, formatDays, initialsOf } from '@/lib/format'
import { daysSince, isDealStalled, type BoardDeal } from '@/lib/pipeline/board'

const NUMBER = 'font-mono tabular-nums'

/** `2026-09-15` → `15/09`. Coluna DATE: fatiada, nunca passada por `new Date` (fuso). */
function formatShortDate(date: string | null): string {
  if (!date) return ''
  const [, month, day] = date.split('-')
  return `${day}/${month}`
}

export function DealCard({
  deal, now, onOpen, isDragging = false,
}: {
  deal: BoardDeal
  now: Date
  onOpen: (dealId: string) => void
  isDragging?: boolean
}) {
  const stalled = isDealStalled(deal.reasons)
  const days = daysSince(deal.stageEnteredAt, now)

  return (
    <article
      className={`relative flex gap-2 border border-linha bg-superficie ${isDragging ? 'opacity-30' : ''}`}
      style={{ borderRadius: 3 }}
    >
      {/* Friso de 3px: o estado do negócio lido antes de qualquer texto. */}
      <span
        aria-hidden="true"
        data-friso={stalled ? 'alerta' : 'ok'}
        className={`w-[3px] flex-shrink-0 ${stalled ? 'bg-alerta' : 'bg-ok'}`}
      />

      <button
        type="button"
        onClick={() => onOpen(deal.id)}
        aria-label={`Abrir negócio de ${deal.clientName}`}
        className={`flex flex-1 flex-col gap-1.5 px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-1 focus-visible:outline-destaque ${deal.unreadCount > 0 ? 'pr-16' : ''}`}
      >
        {/* 1. Quem é o cliente (A.2.6 — tamanho e peso são requisito literal). */}
        <span className="line-clamp-2 text-[13.5px] font-bold leading-tight text-texto-forte">
          {deal.clientName}
        </span>

        {/* 2. O que está sendo vendido. */}
        <span className="truncate text-[12px] leading-tight text-texto-suave">{deal.title}</span>

        {/* 3. Quanto vale, e há quanto tempo está parado aqui. */}
        <span className="flex items-baseline justify-between gap-2">
          <span className={`${NUMBER} text-[13px] font-semibold text-texto`}>{formatBRL(deal.value)}</span>
          <span className={`${NUMBER} text-[11px] ${stalled ? 'text-alerta' : 'text-texto-suave'}`}>
            {formatDays(days)}
          </span>
        </span>

        {/* 4. Quem cuida. */}
        {deal.ownerName ? (
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`${NUMBER} flex h-5 w-5 flex-shrink-0 items-center justify-center border border-linha-forte text-[9px] text-texto-suave`}
              style={{ borderRadius: 2 }}
            >
              {initialsOf(deal.ownerName)}
            </span>
            <span className="truncate text-[11px] text-texto-suave">{deal.ownerName}</span>
          </span>
        ) : null}

        {deal.tags.length > 0 ? (
          <span className="flex flex-wrap gap-1">
            {deal.tags.map((tag) => (
              <span
                key={tag.id}
                className="px-1.5 py-0.5 text-[10px] font-medium text-sobre-etiqueta"
                style={{ backgroundColor: tag.color, borderRadius: 2 }}
              >
                {tag.name}
              </span>
            ))}
          </span>
        ) : null}

        {/* 5. O que fazer. Separado por linha fina, não por caixa (A.2.3). */}
        <span className="mt-0.5 flex items-center justify-between gap-2 border-t border-linha pt-1.5">
          {deal.nextTask ? (
            <>
              <span className="truncate text-[11px] text-texto">{deal.nextTask.title}</span>
              <span className={`${NUMBER} flex-shrink-0 text-[11px] text-texto-suave`}>
                {formatShortDate(deal.nextTask.dueDate)}
              </span>
            </>
          ) : (
            <span className="text-[11px] text-alerta">Sem próximo passo</span>
          )}
        </span>
      </button>

      {deal.unreadCount > 0 ? (
        <span
          className={`${NUMBER} absolute right-2 top-2 bg-destaque px-1.5 py-0.5 text-[10px] font-semibold text-sobre-destaque`}
          style={{ borderRadius: 2 }}
        >
          {deal.unreadCount} {deal.unreadCount === 1 ? 'nova' : 'novas'}
        </span>
      ) : null}
    </article>
  )
}
