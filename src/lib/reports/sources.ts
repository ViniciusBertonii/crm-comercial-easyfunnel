import { conversionRate, type ReportFilters, type ReportPeriod } from './shared'

/**
 * Agregação pura do relatório de origens (Fase 7 — §46).
 *
 * Módulo sem I/O: recebe os leads e negócios já carregados server-side (o SELECT
 * limita ao tenant/pipeline/donos) e devolve uma linha por origem normalizada
 * que apareça em leads OU deals DENTRO do período.
 *
 * Regras de janela temporal:
 * - `leads`/`opportunities`/`campaigns`: linha com `createdAt` no período.
 * - `won`/`revenue`: deals `won` com `closedAt` no período — um negócio ganho no
 *   período pode ter sido criado antes dele e ainda assim conta para a origem,
 *   então `won` NÃO é subconjunto de `opportunities`.
 */

export type SourcesLeadRow = { source: string | null; campaign: string | null; createdAt: string }
export type SourcesDealRow = {
  source: string | null
  value: number | null
  stageType: 'open' | 'won' | 'lost'
  createdAt: string
  closedAt: string | null
}

export type SourcesResult = {
  rows: {
    source: string
    leads: number
    opportunities: number
    won: number
    revenue: number
    conversionRate: number
    averageTicket: number
    campaigns: { campaign: string; leads: number }[]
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

/** `(source ?? '').trim()` → `'Sem origem'` quando vazio. */
function normalizeSource(source: string | null): string {
  const trimmed = (source ?? '').trim()
  return trimmed === '' ? 'Sem origem' : trimmed
}

export function computeSources(input: {
  leads: SourcesLeadRow[]
  deals: SourcesDealRow[]
  filters: ReportFilters
}): SourcesResult {
  const { leads, deals, filters } = input
  const { period } = filters

  const leadsInPeriod = leads
    .filter((l) => inPeriod(l.createdAt, period))
    .map((l) => ({ ...l, source: normalizeSource(l.source) }))
  const dealsCreatedInPeriod = deals
    .filter((d) => inPeriod(d.createdAt, period))
    .map((d) => ({ ...d, source: normalizeSource(d.source) }))
  const dealsWonInPeriod = deals
    .filter((d) => d.stageType === 'won' && inPeriod(d.closedAt, period))
    .map((d) => ({ ...d, source: normalizeSource(d.source) }))

  // Universo de origens: as que aparecem em QUALQUER linha contabilizada no período —
  // leads criados, negócios criados E negócios ganhos. Os ganhos precisam entrar aqui
  // justamente porque a janela deles é `closedAt`, não `createdAt`: sem isso, um negócio
  // criado antes do período e ganho dentro dele sumia do relatório (com a receita junto)
  // sempre que a origem não tivesse nenhuma outra atividade na janela — que é o caso comum
  // em ciclo de venda longo.
  const sources = new Set<string>()
  for (const l of leadsInPeriod) sources.add(l.source)
  for (const d of dealsCreatedInPeriod) sources.add(d.source)
  for (const d of dealsWonInPeriod) sources.add(d.source)

  const rows = [...sources].map((source) => {
    const sourceLeads = leadsInPeriod.filter((l) => l.source === source)
    const opportunities = dealsCreatedInPeriod.filter((d) => d.source === source).length
    const won = dealsWonInPeriod.filter((d) => d.source === source)
    const wonCount = won.length
    const revenue = round2(won.reduce((sum, d) => sum + asNumber(d.value), 0))

    const campaignCounts = new Map<string, number>()
    for (const l of sourceLeads) {
      const campaign = (l.campaign ?? '').trim()
      if (campaign === '') continue
      campaignCounts.set(campaign, (campaignCounts.get(campaign) ?? 0) + 1)
    }
    const campaigns = [...campaignCounts.entries()]
      .map(([campaign, count]) => ({ campaign, leads: count }))
      .sort((a, b) => b.leads - a.leads || a.campaign.localeCompare(b.campaign))

    return {
      source,
      leads: sourceLeads.length,
      opportunities,
      won: wonCount,
      revenue,
      conversionRate: conversionRate(wonCount, opportunities),
      averageTicket: wonCount === 0 ? 0 : round2(revenue / wonCount),
      campaigns,
    }
  })

  rows.sort(
    (a, b) =>
      b.revenue - a.revenue ||
      b.opportunities - a.opportunities ||
      b.leads - a.leads ||
      a.source.localeCompare(b.source),
  )

  return { rows }
}
