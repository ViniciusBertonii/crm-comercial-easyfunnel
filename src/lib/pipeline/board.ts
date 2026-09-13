import type { AttentionReason } from '@/lib/home'

/**
 * Regras puras do quadro do Pipeline (Fase V.2 — Bloco C da spec).
 *
 * Sem I/O e sem DOM: o servidor monta os dados, este módulo decide largura,
 * ordem e posição. É o que torna o soltar previsível — o cartão vai parar
 * exatamente onde o espaço de destino mostrou.
 */

export type BoardDeal = {
  id: string
  title: string
  stageId: string
  /** Empresa, ou contato quando o negócio não tem empresa (A.2.6). */
  clientName: string
  value: number | null
  ownerName: string | null
  stageEnteredAt: string
  reasons: AttentionReason[]
  nextTask: { id: string; title: string; dueDate: string | null } | null
  unreadCount: number
  tags: { id: string; name: string; color: string }[]
}

/**
 * As três razões que acendem o friso de alerta do cartão e alimentam o
 * indicador "Travados". As outras razões de `rankDealsNeedingAttention`
 * (`closing_soon`, `high_value`, `no_upcoming_task`) são contexto, não
 * problema: `no_upcoming_task` sozinha marcaria quase todo negócio do quadro.
 */
export const STALLED_REASONS = ['stuck_in_stage', 'no_recent_activity', 'overdue_task'] as const

export function isDealStalled(reasons: AttentionReason[]): boolean {
  return reasons.some((r) => (STALLED_REASONS as readonly string[]).includes(r))
}

const DAY_MS = 86_400_000

/** Dias inteiros completos desde `iso`. 0 para futuro ou data inválida. */
export function daysSince(iso: string, now: Date = new Date()): number {
  const start = new Date(iso).getTime()
  if (Number.isNaN(start)) return 0
  const diff = now.getTime() - start
  if (diff <= 0) return 0
  return Math.floor(diff / DAY_MS)
}

/**
 * Largura de cada etapa aberta. Cada uma recebe `min`; o que sobra do espaço
 * disponível é repartido em proporção ao valor em aberto. Etapa sem valor fica
 * no mínimo. Se os mínimos já não cabem, todas ficam no mínimo e o quadro rola
 * na horizontal.
 *
 * A sobra da divisão inteira vai para a etapa de maior valor, para que a soma
 * feche exatamente com `available` e não apareça uma fresta de 1-2px no fim.
 */
export function computeStageWidths(values: number[], available: number, min = 272): number[] {
  if (values.length === 0) return []

  const widths = values.map(() => min)
  const extra = available - min * values.length
  if (extra <= 0) return widths

  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0)
  if (total <= 0) return widths

  let distributed = 0
  for (let i = 0; i < values.length; i++) {
    const share = Math.floor((Math.max(0, values[i]) / total) * extra)
    widths[i] += share
    distributed += share
  }

  const remainder = extra - distributed
  if (remainder > 0) {
    let biggest = 0
    for (let i = 1; i < values.length; i++) {
      if (Math.max(0, values[i]) > Math.max(0, values[biggest])) biggest = i
    }
    widths[biggest] += remainder
  }

  return widths
}

/**
 * Ordem fixa da coluna: primeiro quem pede atenção, depois maior valor.
 * Não existe ordem manual (não há coluna de posição em `deals`), então esta é
 * a única ordem — e é o que faz o espaço de destino poder prometer a posição.
 * Desempate por `id` para a ordem ser estável entre renderizações.
 */
export function sortStageDeals(deals: BoardDeal[]): BoardDeal[] {
  return [...deals].sort((a, b) => {
    const stalledA = isDealStalled(a.reasons)
    const stalledB = isDealStalled(b.reasons)
    if (stalledA !== stalledB) return stalledA ? -1 : 1
    const valueA = a.value ?? 0
    const valueB = b.value ?? 0
    if (valueA !== valueB) return valueB - valueA
    return a.id.localeCompare(b.id)
  })
}

/**
 * Índice em que `dragged` vai ficar na coluna de destino, dada a mesma ordem
 * de `sortStageDeals`. `dealsWithoutDragged` são os cartões da coluna de
 * destino sem o cartão arrastado.
 */
export function dropIndex(dealsWithoutDragged: BoardDeal[], dragged: BoardDeal): number {
  const ordered = sortStageDeals([...dealsWithoutDragged, dragged])
  return ordered.findIndex((d) => d.id === dragged.id)
}

/** Move o cartão de etapa numa cópia. A lista original é o estado a restaurar se a action falhar. */
export function applyOptimisticMove(deals: BoardDeal[], dealId: string, stageId: string): BoardDeal[] {
  return deals.map((d) => (d.id === dealId ? { ...d, stageId } : d))
}
