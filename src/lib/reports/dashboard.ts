import {
  averageCycleDays,
  bucketByDay,
  bucketByMonth,
  bucketByWeek,
  chooseBucket,
  conversionRate,
  effectiveProbability,
  percentDelta,
  type ReportFilters,
  type ReportPeriod,
} from './shared'

/**
 * Agregação pura do dashboard comercial (Fase 7 — relatório principal).
 *
 * Módulo sem I/O: recebe linhas já carregadas pela Task 17 (o SELECT server-side
 * limita ao tenant/pipeline/donos e clampa ao período) e devolve KPIs, deltas
 * vs. período anterior e a série de receita ganha por bucket.
 *
 * Decisão sobre `pipelineValue` / `weightedForecast` no período anterior: eles são
 * um "snapshot" de negócios abertos AGORA e não têm equivalente histórico — o
 * SELECT da Task 17 traz o snapshot de abertos só para o período atual, e para o
 * anterior traz apenas os abertos criados/fechados naquela janela. Comparar os dois
 * produz um Δ% sistematicamente inflado (pipeline inteiro vs. um recorte dele), então
 * o delta dessas duas chaves é forçado a `null` — `KpiCard` já renderiza `—` nesse
 * caso. As outras 8 chaves têm janelas simétricas e mantêm `percentDelta` normal.
 */

export type DashboardDealRow = {
  id: string
  value: number | null
  createdAt: string
  closedAt: string | null
  stageType: 'open' | 'won' | 'lost'
  probability: number | null
  stageProbability: number | null
}

export type DashboardActivityRow = { id: string; occurredAt: string }

export type DashboardKpis = {
  dealsCreated: number
  dealsWon: number
  dealsLost: number
  revenueWon: number
  pipelineValue: number
  averageTicket: number
  conversionRate: number
  averageCycleDays: number
  activities: number
  weightedForecast: number
}

export type DashboardResult = {
  kpis: DashboardKpis
  deltas: Record<keyof DashboardKpis, number | null>
  revenueSeries: { label: string; value: number }[]
}

/**
 * KPIs que são snapshot do estado atual dos negócios abertos, não uma medida do
 * período. Não existe base comparável no período anterior → `delta` sempre `null`.
 */
const SNAPSHOT_KPIS = new Set<keyof DashboardKpis>(['pipelineValue', 'weightedForecast'])

const asNumber = (value: number | null): number => (value == null ? 0 : value)

/** `true` quando `start <= t <= end` para um ISO string (rejeita null e datas inválidas). */
function inPeriod(iso: string | null, period: ReportPeriod): boolean {
  if (!iso) return false
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return false
  return t >= period.start.getTime() && t <= period.end.getTime()
}

function wonInPeriod(deals: DashboardDealRow[], period: ReportPeriod): DashboardDealRow[] {
  return deals.filter((d) => d.stageType === 'won' && inPeriod(d.closedAt, period))
}

function computeKpis(
  deals: DashboardDealRow[],
  activities: DashboardActivityRow[],
  period: ReportPeriod,
): DashboardKpis {
  const won = wonInPeriod(deals, period)
  const lost = deals.filter((d) => d.stageType === 'lost' && inPeriod(d.closedAt, period))
  const open = deals.filter((d) => d.stageType === 'open')

  const dealsWon = won.length
  const dealsLost = lost.length
  const revenueWon = won.reduce((sum, d) => sum + asNumber(d.value), 0)

  const weightedForecast = open.reduce((sum, d) => {
    const prob = effectiveProbability(d.probability, d.stageProbability)
    if (prob === null) return sum
    return sum + (asNumber(d.value) * prob) / 100
  }, 0)

  return {
    dealsCreated: deals.filter((d) => inPeriod(d.createdAt, period)).length,
    dealsWon,
    dealsLost,
    revenueWon,
    pipelineValue: open.reduce((sum, d) => sum + asNumber(d.value), 0),
    averageTicket: dealsWon === 0 ? 0 : revenueWon / dealsWon,
    conversionRate: conversionRate(dealsWon, dealsWon + dealsLost),
    averageCycleDays: averageCycleDays(
      won.map((d) => ({ createdAt: d.createdAt, closedAt: d.closedAt })),
    ),
    activities: activities.filter((a) => inPeriod(a.occurredAt, period)).length,
    weightedForecast,
  }
}

function revenueSeries(
  deals: DashboardDealRow[],
  period: ReportPeriod,
): { label: string; value: number }[] {
  const won = wonInPeriod(deals, period)
  const dateKey = (d: DashboardDealRow) => d.closedAt as string
  const granularity = chooseBucket(period)
  const buckets =
    granularity === 'day'
      ? bucketByDay(won, dateKey, period)
      : granularity === 'week'
        ? bucketByWeek(won, dateKey, period)
        : bucketByMonth(won, dateKey, period)

  return buckets.map((bucket) => ({
    label: bucket.label,
    value: bucket.items.reduce((sum, d) => sum + asNumber(d.value), 0),
  }))
}

export function computeDashboard(input: {
  current: { deals: DashboardDealRow[]; activities: DashboardActivityRow[] }
  previous: { deals: DashboardDealRow[]; activities: DashboardActivityRow[] }
  filters: ReportFilters
}): DashboardResult {
  const { current, previous, filters } = input

  const kpis = computeKpis(current.deals, current.activities, filters.period)
  const previousKpis = computeKpis(previous.deals, previous.activities, filters.previousPeriod)

  const deltas = {} as Record<keyof DashboardKpis, number | null>
  for (const key of Object.keys(kpis) as (keyof DashboardKpis)[]) {
    deltas[key] = SNAPSHOT_KPIS.has(key) ? null : percentDelta(kpis[key], previousKpis[key])
  }

  return {
    kpis,
    deltas,
    revenueSeries: revenueSeries(current.deals, filters.period),
  }
}
