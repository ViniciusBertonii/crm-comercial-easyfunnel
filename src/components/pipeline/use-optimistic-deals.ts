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
 * (`deal.stageId === intent.from`). Isso já resolve o caso de outra pessoa
 * mover o mesmo negócio para uma terceira etapa: o servidor não bate mais com
 * `intent.from` e vence, em vez do cartão ficar preso numa intenção velha.
 *
 * O caso que falta — servidor confirma o destino — precisa de limpeza
 * explícita: quando `serverDeals` já mostra `intent.to`, a entrada em
 * `pending` cumpriu seu papel e é descartada abaixo, durante a própria
 * renderização. Sem isso, a intenção velha continuaria em `pending` e
 * ressuscitaria se o negócio *voltasse* para a etapa de origem (outra pessoa
 * devolvendo) — o cartão ficaria preso na etapa errada até recarregar a
 * página.
 */
export function useOptimisticDeals(
  serverDeals: BoardDeal[],
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => Promise<MoveResult>,
) {
  const [pending, setPending] = useState<Record<string, { from: string; to: string }>>({})
  const [error, setError] = useState('')

  // Ajuste de estado durante a renderização (padrão oficial do React para reagir a uma
  // prop nova — o `ThemeProvider` do projeto já faz prop-sync assim). A comparação aqui é
  // por VALOR (`pending[d.id]?.to === d.stageId`), não por referência de array: depois da
  // limpeza a condição fica falsa e a atualização converge, ao contrário do desenho
  // anterior (comparar `serverDeals` por referência), que nunca convergia e causava um
  // laço infinito de renderização.
  const settled = serverDeals.filter((d) => pending[d.id]?.to === d.stageId).map((d) => d.id)
  if (settled.length > 0) {
    setPending((prev) => {
      const next = { ...prev }
      for (const id of settled) delete next[id]
      return next
    })
  }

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
