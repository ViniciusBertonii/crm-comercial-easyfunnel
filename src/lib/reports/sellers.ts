import {
  averageCycleDays,
  conversionRate,
  type ReportFilters,
  type ReportPeriod,
} from './shared'

/**
 * Agregação pura de performance de vendedores (Fase 7 — §45).
 *
 * Módulo sem I/O: recebe os negócios e atividades já carregados server-side
 * (o SELECT limita ao tenant/pipeline/donos) mais o mapa de nomes de TODOS os
 * membros da org (Task 25 passa todos) e devolve uma linha por vendedor com as
 * métricas do período.
 *
 * Regras de janela temporal:
 * - `opportunities`/`pipelineValue`: snapshot dos negócios `open`, qualquer data.
 * - `sales`/`revenue`/`losses`/`activities`/`averageCycleDays`: só o que tem
 *   `closedAt`/`occurredAt` dentro de `filters.period`.
 *
 * Linhas: uma por id em `ownerNames` UNIÃO qualquer `ownerId` que apareça em
 * `deals`/`activities` fora do mapa. `null` só entra se aparecer nos dados
 * (`ownerName: 'Sem responsável'`). Para ids conhecidos sem nome no mapa,
 * `ownerName = id`.
 */

export type SellersDealRow = {
  ownerId: string | null
  value: number | null
  stageType: 'open' | 'won' | 'lost'
  createdAt: string
  closedAt: string | null
}

export type SellersActivityRow = { ownerId: string | null; occurredAt: string }

export type SellersResult = {
  rows: {
    ownerId: string | null
    ownerName: string
    opportunities: number
    pipelineValue: number
    sales: number
    revenue: number
    conversionRate: number
    averageTicket: number
    activities: number
    averageCycleDays: number
    losses: number
  }[]
}

const asNumber = (value: number | null): number => (value == null ? 0 : value)
const round2 = (n: number): number => Math.round(n * 100) / 100

/** `true` quando `start <= t <= end` para um ISO string (rejeita null e datas inválidas). */
function inPeriod(iso: string | null, period: ReportPeriod): boolean {
  if (!iso) return false
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return false
  return t >= period.start.getTime() && t <= period.end.getTime()
}

export function computeSellers(input: {
  deals: SellersDealRow[]
  activities: SellersActivityRow[]
  ownerNames: Record<string, string>
  filters: ReportFilters
}): SellersResult {
  const { deals, activities, ownerNames, filters } = input
  const { period } = filters

  // Universo de owners: mapa + qualquer ownerId visto nos dados.
  const knownIds = new Set<string>(Object.keys(ownerNames))
  const ids = new Set<string | null>(knownIds)
  let sawNull = false
  for (const deal of deals) {
    if (deal.ownerId === null) sawNull = true
    else ids.add(deal.ownerId)
  }
  for (const act of activities) {
    if (act.ownerId === null) sawNull = true
    else ids.add(act.ownerId)
  }
  if (sawNull) ids.add(null)

  const rows = [...ids].map((ownerId) => {
    const ownerDeals = deals.filter((d) => d.ownerId === ownerId)
    const ownerActivities = activities.filter((a) => a.ownerId === ownerId)

    const openDeals = ownerDeals.filter((d) => d.stageType === 'open')
    const wonInPeriod = ownerDeals.filter(
      (d) => d.stageType === 'won' && inPeriod(d.closedAt, period),
    )
    const lostInPeriod = ownerDeals.filter(
      (d) => d.stageType === 'lost' && inPeriod(d.closedAt, period),
    )

    const opportunities = openDeals.length
    const pipelineValue = round2(openDeals.reduce((sum, d) => sum + asNumber(d.value), 0))
    const sales = wonInPeriod.length
    const revenue = round2(wonInPeriod.reduce((sum, d) => sum + asNumber(d.value), 0))
    const losses = lostInPeriod.length
    const activityCount = ownerActivities.filter((a) => inPeriod(a.occurredAt, period)).length

    const ownerName =
      ownerId === null ? 'Sem responsável' : (ownerNames[ownerId] ?? ownerId)

    return {
      ownerId,
      ownerName,
      opportunities,
      pipelineValue,
      sales,
      revenue,
      conversionRate: conversionRate(sales, sales + losses),
      averageTicket: sales === 0 ? 0 : round2(revenue / sales),
      activities: activityCount,
      averageCycleDays: averageCycleDays(
        wonInPeriod.map((d) => ({ createdAt: d.createdAt, closedAt: d.closedAt })),
      ),
      losses,
    }
  })

  rows.sort(
    (a, b) =>
      b.revenue - a.revenue ||
      b.pipelineValue - a.pipelineValue ||
      a.ownerName.localeCompare(b.ownerName),
  )

  return { rows }
}
