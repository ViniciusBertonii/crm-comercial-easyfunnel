/**
 * Agregação pura do pipeline analytics (Fase 7 — §43).
 *
 * Módulo sem I/O: recebe as etapas do pipeline, os negócios abertos já
 * carregados (o SELECT server-side limita ao tenant/pipeline/donos) e as
 * linhas de `deal_stage_history` dessas etapas, e devolve, por etapa `open`
 * ordenada por `position`:
 * - `totalValue`     = Σ `value` (null→0) dos negócios abertos na etapa
 * - `dealCount`      = quantidade desses negócios
 * - `avgDaysInStage` = média das durações FECHADAS em `deal_stage_history`
 *                      dessa etapa, em dias (1 casa decimal); `0` sem histórico
 * - `stuckCount`     = negócios abertos há mais de `stuckThresholdDays` (14)
 *                      sem mudar de etapa
 *
 * Etapas `won`/`lost` nunca aparecem no resultado.
 */

export type PipelineOpenDealRow = {
  id: string
  value: number | null
  stageId: string
  stageEnteredAt: string
}

export type PipelineHistoryRow = { stageId: string; durationSeconds: number | null }

export type PipelineResult = {
  stages: {
    stageId: string
    stageName: string
    totalValue: number
    dealCount: number
    avgDaysInStage: number
    stuckCount: number
  }[]
  stuckThresholdDays: number
}

const STUCK_THRESHOLD_DAYS = 14

const asNumber = (value: number | null): number => (value == null ? 0 : value)
const round1 = (n: number): number => Math.round(n * 10) / 10

export function computePipeline(input: {
  stages: { stageId: string; stageName: string; position: number; stageType: 'open' | 'won' | 'lost' }[]
  openDeals: PipelineOpenDealRow[]
  history: PipelineHistoryRow[]
  now: Date
}): PipelineResult {
  const { stages, openDeals, history, now } = input

  const openStages = stages
    .filter((s) => s.stageType === 'open')
    .sort((a, b) => a.position - b.position)

  const nowMs = now.getTime()

  return {
    stuckThresholdDays: STUCK_THRESHOLD_DAYS,
    stages: openStages.map((stage) => {
      const deals = openDeals.filter((d) => d.stageId === stage.stageId)

      const closedDurations = history
        .filter((h) => h.stageId === stage.stageId && h.durationSeconds != null)
        .map((h) => (h.durationSeconds as number) / 86_400)

      const avgDaysInStage =
        closedDurations.length === 0
          ? 0
          : round1(closedDurations.reduce((sum, d) => sum + d, 0) / closedDurations.length)

      const stuckCount = deals.filter((d) => {
        const enteredMs = new Date(d.stageEnteredAt).getTime()
        return (nowMs - enteredMs) / 86_400_000 > STUCK_THRESHOLD_DAYS
      }).length

      return {
        stageId: stage.stageId,
        stageName: stage.stageName,
        totalValue: deals.reduce((sum, d) => sum + asNumber(d.value), 0),
        dealCount: deals.length,
        avgDaysInStage,
        stuckCount,
      }
    }),
  }
}
