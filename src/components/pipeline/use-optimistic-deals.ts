'use client'

import { useState } from 'react'
import type { BoardDeal } from '@/lib/pipeline/board'

type MoveResult = { ok: true; data: unknown } | { ok: false; message: string }

/**
 * Movimento otimista e reversível (spec C.3): o cartão muda de coluna na hora e
 * volta se a Server Action responder `ok: false`. Nunca `try/catch` em volta da
 * action — o contrato `ActionResult` é o caminho do erro.
 *
 * O estado guarda só a *intenção* de movimento por negócio (`{ from, to }`), não
 * uma segunda cópia da lista. `deals` é sempre derivado de `serverDeals` durante
 * a própria renderização — sem `setState` em efeito, sem laço de renderização,
 * mesmo que quem chama recrie o array a cada render (`.map`, `.filter`, `[...]`).
 *
 * A intenção só é aplicada enquanto o servidor ainda mostra a etapa de origem
 * (`deal.stageId === intent.from`). Isso resolve dois casos sozinho, sem
 * limpeza manual: quando o servidor confirma o movimento (passa a mandar
 * `intent.to`), a condição já não bate e a intenção some; e se outra pessoa
 * mover o mesmo negócio para uma terceira etapa, o servidor também já não bate
 * com `intent.from` e vence, em vez do cartão ficar preso numa intenção velha.
 */
export function useOptimisticDeals(
  serverDeals: BoardDeal[],
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => Promise<MoveResult>,
) {
  const [pending, setPending] = useState<Record<string, { from: string; to: string }>>({})
  const [error, setError] = useState('')

  const deals = serverDeals.map((deal) => {
    const intent = pending[deal.id]
    return intent && deal.stageId === intent.from ? { ...deal, stageId: intent.to } : deal
  })

  async function move(dealId: string, stageId: string, lossReasonId?: string) {
    const from = serverDeals.find((d) => d.id === dealId)?.stageId
    if (from === undefined || from === stageId) return

    setPending((prev) => ({ ...prev, [dealId]: { from, to: stageId } }))
    setError('')

    const result = await onMoveDeal(dealId, stageId, lossReasonId)
    if (!result.ok) {
      setPending((prev) => {
        const next = { ...prev }
        delete next[dealId]
        return next
      })
      setError(result.message)
    }
  }

  return { deals, error, move, clearError: () => setError('') }
}
