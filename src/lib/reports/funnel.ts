import { conversionRate, type ReportFilters, type ReportPeriod } from './shared'

/**
 * Agregação pura do funil de conversão (Fase 7 — §42).
 *
 * Módulo sem I/O: recebe as etapas do pipeline (a Task server-side já exclui
 * etapas `lost`) e as linhas de `deal_stage_history` com `entered_at` no período,
 * e devolve, por etapa ordenada por `position`:
 * - `count`  = negócios distintos que entraram naquela etapa no período
 * - `pctOfTop` = `count / count[0] * 100` (0 se o topo é 0)
 * - `dropoffPct` = queda vs. a etapa anterior; `null` na primeira etapa
 *
 * Decisão sobre `dropoffPct` quando `count[i-1] === 0`: retorna `null` (não 0).
 * Não há queda mensurável a partir de uma etapa sem entradas — `null` mantém a
 * mesma semântica de "indefinido" usada em `percentDelta` no módulo shared, e
 * evita reportar uma falsa retenção/queda de 0%.
 */

export type FunnelStageRow = { stageId: string; stageName: string; position: number }
export type FunnelEntryRow = { dealId: string; stageId: string; enteredAt: string }
export type FunnelResult = {
  steps: { label: string; count: number; pctOfTop: number; dropoffPct: number | null }[]
}

/** `true` quando `start <= t <= end` para um ISO string (rejeita datas inválidas). */
function inPeriod(iso: string, period: ReportPeriod): boolean {
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return false
  return t >= period.start.getTime() && t <= period.end.getTime()
}

const round1 = (n: number): number => Math.round(n * 10) / 10

export function computeFunnel(input: {
  stages: FunnelStageRow[]
  entries: FunnelEntryRow[]
  filters: ReportFilters
}): FunnelResult {
  const { stages, entries, filters } = input

  const ordered = [...stages].sort((a, b) => a.position - b.position)

  // Negócios distintos por etapa, só entradas dentro do período.
  const dealsByStage = new Map<string, Set<string>>()
  for (const stage of ordered) dealsByStage.set(stage.stageId, new Set())
  for (const entry of entries) {
    const set = dealsByStage.get(entry.stageId)
    if (!set) continue
    if (!inPeriod(entry.enteredAt, filters.period)) continue
    set.add(entry.dealId)
  }

  const counts = ordered.map((stage) => dealsByStage.get(stage.stageId)!.size)
  const top = counts[0] ?? 0

  return {
    steps: ordered.map((stage, i) => {
      const count = counts[i]
      const previous = i === 0 ? null : counts[i - 1]
      const dropoffPct =
        previous === null || previous === 0 ? null : round1((1 - count / previous) * 100)
      return {
        label: stage.stageName,
        count,
        pctOfTop: conversionRate(count, top),
        dropoffPct,
      }
    }),
  }
}
