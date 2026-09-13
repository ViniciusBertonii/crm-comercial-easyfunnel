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
 * Precisa de limpeza explícita em dois casos, não só um — descartar a
 * entrada em `pending` quando ela já cumpriu seu papel:
 *
 * 1. Servidor confirma o destino (`serverDeals` já mostra `intent.to`). Sem
 *    isso, a intenção velha ressuscitaria se o negócio *voltasse* para a
 *    etapa de origem (outra pessoa devolvendo) — preso na etapa errada até
 *    recarregar a página.
 * 2. O negócio some de `serverDeals`. `loadPipelineBoardWithClient` só traz
 *    negócios de etapas abertas — mover para Ganho/Perdido tira o negócio da
 *    lista, e ele nunca vai "aparecer" lá para bater com `intent.to`. Sem
 *    esse segundo gatilho a intenção nunca seria descartada: se alguém
 *    reabrir o negócio para a etapa de origem depois, ele reapareceria na
 *    lista batendo com `intent.from`, e a intenção velha o arrastaria de
 *    volta para a etapa fechada — onde `ClosedColumn` não desenha cartão
 *    nenhum, deixando o negócio invisível no quadro.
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
  const serverDealsById = new Map(serverDeals.map((d) => [d.id, d]))
  const settled = Object.keys(pending).filter((id) => {
    const serverDeal = serverDealsById.get(id)
    return serverDeal === undefined || serverDeal.stageId === pending[id].to
  })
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
