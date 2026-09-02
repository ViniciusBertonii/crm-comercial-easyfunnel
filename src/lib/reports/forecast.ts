import { getLocalDateISO } from '@/lib/dates'
import { effectiveProbability, type ReportFilters, type ReportPeriod } from './shared'

/**
 * Agregação pura da previsão de vendas / forecast (Fase 7 — §44).
 *
 * Módulo sem I/O: recebe os negócios já carregados server-side (o SELECT
 * limita ao tenant/pipeline/donos) e devolve os totais ponderados, a quebra
 * por dono e a quebra por mês de fechamento previsto.
 *
 * `effProb` = `effectiveProbability(probability, stageProbability)` — probabilidade
 * do negócio quando definida (0 vale), senão a da etapa, senão `null`.
 *
 * Decisão sobre `byMonth`: agrupamento manual (não `bucketByMonth` do shared).
 * Motivo: precisamos de um bucket extra `'Sem data'` para os open sem
 * `expectedCloseDate`, e só queremos linhas com movimento (weighted ou closed
 * não-zero) — `bucketByMonth` emite TODOS os meses do range, inclusive vazios,
 * e não tem noção de "sem data". Rótulo pt-BR `mmm/aa` (ex.: `set/26`), mesma
 * convenção do `bucketByMonth`. `'Sem data'` ordena por último.
 *
 * Chave do mês por branch:
 * - `expectedCloseDate` é coluna DATE (só `YYYY-MM-DD`) → `slice(0, 7)` direto.
 * - `closedAt` é `timestamptz` serializado em UTC → a chave vem do TEMPO LOCAL
 *   (`getLocalDateISO(new Date(closedAt))`), igual a `dashboard.ts`/`shared.ts`,
 *   para não jogar um negócio fechado 30/09 23:30 (São Paulo) em outubro e
 *   divergir de `totals.closed` (comparação por epoch). `TZ` está pinado em
 *   `next.config.ts`, então o tempo local é determinístico.
 *
 * Decisão sobre `closed` em `byMonth`/`byOwner`: usa os mesmos won-no-período
 * de `totals.closed` (won com `closedAt` dentro de `filters.period`), para que
 * as quebras somem exatamente o total.
 */

export type ForecastDealRow = {
  id: string
  value: number | null
  ownerId: string | null
  stageType: 'open' | 'won' | 'lost'
  closedAt: string | null
  expectedCloseDate: string | null
  probability: number | null
  stageProbability: number | null
}

export type ForecastResult = {
  totals: { pipelineTotal: number; weighted: number; likely: number; closed: number }
  byOwner: {
    ownerId: string | null
    ownerName: string
    pipelineTotal: number
    weighted: number
    closed: number
  }[]
  byMonth: { label: string; weighted: number; closed: number }[]
  unprobabilized: number // nº de open sem probabilidade efetiva
}

const PT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const SEM_DATA = 'Sem data'
const SEM_DATA_SORT = '9999-99'

const asNumber = (value: number | null): number => (value == null ? 0 : value)
const round2 = (n: number): number => Math.round(n * 100) / 100

/** `true` quando `start <= t <= end` para um ISO string (rejeita null e datas inválidas). */
function inPeriod(iso: string | null, period: ReportPeriod): boolean {
  if (!iso) return false
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return false
  return t >= period.start.getTime() && t <= period.end.getTime()
}

/** `YYYY-MM` de uma coluna DATE (`2026-09-20`) — sem tempo, sem fuso. */
function dateColumnMonthKey(iso: string): string {
  return iso.slice(0, 7)
}

/** `YYYY-MM` de um `timestamptz` no TEMPO LOCAL (TZ pinado em next.config.ts). */
function timestampMonthKey(iso: string): string {
  return getLocalDateISO(new Date(iso)).slice(0, 7)
}

/** Rótulo pt-BR `mmm/aa` a partir de uma chave `YYYY-MM`. */
function monthLabel(key: string): string {
  const [year, month] = key.split('-')
  return `${PT_MONTHS[Number(month) - 1]}/${year.slice(-2)}`
}

/** Contribuição ponderada de um negócio aberto: `value * effProb / 100`, ou `null` sem effProb. */
function weightedContribution(deal: ForecastDealRow): number | null {
  const prob = effectiveProbability(deal.probability, deal.stageProbability)
  if (prob === null) return null
  return (asNumber(deal.value) * prob) / 100
}

type Totals = ForecastResult['totals']

function computeTotals(deals: ForecastDealRow[], period: ReportPeriod): Totals {
  const open = deals.filter((d) => d.stageType === 'open')
  const won = deals.filter((d) => d.stageType === 'won' && inPeriod(d.closedAt, period))

  let pipelineTotal = 0
  let weighted = 0
  let likely = 0
  for (const deal of open) {
    const value = asNumber(deal.value)
    pipelineTotal += value
    const contribution = weightedContribution(deal)
    if (contribution !== null) weighted += contribution
    const prob = effectiveProbability(deal.probability, deal.stageProbability)
    if (prob !== null && prob >= 50) likely += value
  }

  const closed = won.reduce((sum, d) => sum + asNumber(d.value), 0)

  return {
    pipelineTotal: round2(pipelineTotal),
    weighted: round2(weighted),
    likely: round2(likely),
    closed: round2(closed),
  }
}

function buildByOwner(
  deals: ForecastDealRow[],
  filters: ReportFilters,
  ownerNames: Record<string, string>,
): ForecastResult['byOwner'] {
  const ids = new Set<string | null>()
  for (const deal of deals) ids.add(deal.ownerId)

  const rows = [...ids].map((ownerId) => {
    const scoped = deals.filter((d) => d.ownerId === ownerId)
    const totals = computeTotals(scoped, filters.period)
    const ownerName =
      ownerId === null
        ? 'Sem responsável'
        : (ownerNames[ownerId] ?? ownerId)
    return {
      ownerId,
      ownerName,
      pipelineTotal: totals.pipelineTotal,
      weighted: totals.weighted,
      closed: totals.closed,
    }
  })

  return rows.sort((a, b) => b.pipelineTotal - a.pipelineTotal)
}

function buildByMonth(
  deals: ForecastDealRow[],
  period: ReportPeriod,
): ForecastResult['byMonth'] {
  const buckets = new Map<string, { label: string; sortKey: string; weighted: number; closed: number }>()

  const ensure = (sortKey: string, label: string) => {
    let bucket = buckets.get(sortKey)
    if (!bucket) {
      bucket = { label, sortKey, weighted: 0, closed: 0 }
      buckets.set(sortKey, bucket)
    }
    return bucket
  }

  for (const deal of deals) {
    if (deal.stageType !== 'open') continue
    const contribution = weightedContribution(deal)
    if (contribution === null) continue
    if (deal.expectedCloseDate === null) {
      ensure(SEM_DATA_SORT, SEM_DATA).weighted += contribution
    } else {
      const key = dateColumnMonthKey(deal.expectedCloseDate)
      ensure(key, monthLabel(key)).weighted += contribution
    }
  }

  for (const deal of deals) {
    if (deal.stageType !== 'won' || !inPeriod(deal.closedAt, period)) continue
    const key = timestampMonthKey(deal.closedAt as string)
    ensure(key, monthLabel(key)).closed += asNumber(deal.value)
  }

  return [...buckets.values()]
    .map((b) => ({
      label: b.label,
      sortKey: b.sortKey,
      weighted: round2(b.weighted),
      closed: round2(b.closed),
    }))
    .filter((b) => b.weighted !== 0 || b.closed !== 0)
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
    .map(({ label, weighted, closed }) => ({ label, weighted, closed }))
}

export function computeForecast(input: {
  deals: ForecastDealRow[]
  filters: ReportFilters
  ownerNames: Record<string, string>
}): ForecastResult {
  const { deals, filters, ownerNames } = input

  const unprobabilized = deals.filter(
    (d) =>
      d.stageType === 'open' &&
      effectiveProbability(d.probability, d.stageProbability) === null,
  ).length

  return {
    totals: computeTotals(deals, filters.period),
    byOwner: buildByOwner(deals, filters, ownerNames),
    byMonth: buildByMonth(deals, filters.period),
    unprobabilized,
  }
}
