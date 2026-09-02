import { getLocalDateISO } from '@/lib/dates'
import type { ReportFilters, ReportPeriod } from './shared'

/**
 * Agregação pura do relatório de motivos de perda (Fase 7 — §47).
 *
 * Módulo sem I/O: recebe os negócios perdidos já carregados server-side (o
 * SELECT limita ao tenant/pipeline/donos e ao período) e devolve uma linha por
 * motivo de perda distinto, com quebra por dono e por etapa de origem, além do
 * bucket mensal por mês de fechamento.
 *
 * Convenção de fuso: `closedAt` é `timestamptz` serializado em UTC. A chave do
 * mês vem do TEMPO LOCAL (`getLocalDateISO(new Date(closedAt)).slice(0, 7)`),
 * igual a `forecast.ts`/`dashboard.ts`/`shared.ts` — o fix da Task 22 foi
 * exatamente por isso: não jogar um negócio perdido 30/09 23:30 (São Paulo) em
 * outubro. `TZ` está pinado em `next.config.ts`.
 */

export type LossesDealRow = {
  id: string
  lossReasonId: string | null
  value: number | null
  ownerId: string | null
  closedAt: string | null
  priorStageName: string | null // etapa open de onde saiu p/ perdido; null se indisponível
}

export type LossesResult = {
  rows: {
    lossReasonId: string | null
    label: string
    count: number
    lostValue: number
    byOwner: { ownerName: string; count: number }[]
    byStage: { stageName: string; count: number }[]
  }[]
  monthly: { label: string; count: number; lostValue: number }[]
}

const PT_MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const SEM_RESPONSAVEL = 'Sem responsável'
const SEM_MOTIVO = 'Sem motivo'
const ETAPA_NAO_REGISTRADA = 'Etapa não registrada'

const asNumber = (value: number | null): number => (value == null ? 0 : value)
const round2 = (n: number): number => Math.round(n * 100) / 100

/** `true` quando `start <= t <= end` para um ISO string (rejeita null e datas inválidas). */
function inPeriod(iso: string | null, period: ReportPeriod): boolean {
  if (!iso) return false
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return false
  return t >= period.start.getTime() && t <= period.end.getTime()
}

/** `YYYY-MM` de um `timestamptz` no TEMPO LOCAL (TZ pinado em next.config.ts). */
function localMonthKey(iso: string): string {
  return getLocalDateISO(new Date(iso)).slice(0, 7)
}

/** Rótulo pt-BR `mmm/aa` a partir de uma chave `YYYY-MM`. */
function monthLabel(key: string): string {
  const [year, month] = key.split('-')
  return `${PT_MONTHS[Number(month) - 1]}/${year.slice(-2)}`
}

/** Conta ocorrências e devolve `[{ name, count }]` ordenado por count desc, name asc. */
function groupByCount(names: string[]): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

export function computeLosses(input: {
  lostDeals: LossesDealRow[]
  reasonLabels: Record<string, string>
  ownerNames: Record<string, string>
  filters: ReportFilters
}): LossesResult {
  const { lostDeals, reasonLabels, ownerNames, filters } = input
  const { period } = filters

  const deals = lostDeals.filter((d) => inPeriod(d.closedAt, period))

  const reasonIds = new Set<string | null>()
  for (const d of deals) reasonIds.add(d.lossReasonId)

  const rows = [...reasonIds].map((lossReasonId) => {
    const forReason = deals.filter((d) => d.lossReasonId === lossReasonId)
    const label =
      lossReasonId === null ? SEM_MOTIVO : (reasonLabels[lossReasonId] ?? lossReasonId)

    const byOwner = groupByCount(
      forReason.map((d) =>
        d.ownerId === null ? SEM_RESPONSAVEL : (ownerNames[d.ownerId] ?? d.ownerId),
      ),
    ).map(({ name, count }) => ({ ownerName: name, count }))

    const byStage = groupByCount(
      forReason.map((d) => d.priorStageName ?? ETAPA_NAO_REGISTRADA),
    ).map(({ name, count }) => ({ stageName: name, count }))

    return {
      lossReasonId,
      label,
      count: forReason.length,
      lostValue: round2(forReason.reduce((sum, d) => sum + asNumber(d.value), 0)),
      byOwner,
      byStage,
    }
  })

  rows.sort(
    (a, b) => b.count - a.count || b.lostValue - a.lostValue || a.label.localeCompare(b.label),
  )

  const monthBuckets = new Map<string, { count: number; lostValue: number }>()
  for (const d of deals) {
    const key = localMonthKey(d.closedAt as string)
    const bucket = monthBuckets.get(key) ?? { count: 0, lostValue: 0 }
    bucket.count += 1
    bucket.lostValue += asNumber(d.value)
    monthBuckets.set(key, bucket)
  }

  const monthly = [...monthBuckets.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, b]) => ({ label: monthLabel(key), count: b.count, lostValue: round2(b.lostValue) }))

  return { rows, monthly }
}
