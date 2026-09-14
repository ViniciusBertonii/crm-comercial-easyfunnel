import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { computeForecast, type ForecastDealRow } from '@/lib/reports/forecast'
import { computeFunnel, type FunnelEntryRow } from '@/lib/reports/funnel'
import { rankDealsNeedingAttention, type AttentionReason } from '@/lib/home'
import { getLocalDateISO } from '@/lib/dates'
import { daysSince, type BoardDeal } from '@/lib/pipeline/board'
import { computeBoardIndicators, stageEntryConversions, type BoardIndicators } from '@/lib/pipeline/indicators'

/**
 * Carrega tudo que o quadro do Pipeline mostra (Fase V.2 — spec C.1/C.2).
 *
 * Os indicadores saem de `computeForecast`/`computeFunnel` e as razões de
 * atenção de `rankDealsNeedingAttention` — as mesmas funções da Home e dos
 * Relatórios. Nada é recalculado por um segundo caminho, senão o quadro e o
 * relatório discordam na frente do cliente.
 *
 * O isolamento entre organizações é da RLS: os `.eq('organization_id', …)'
 * daqui são escopo de consulta, não barreira.
 */

const FUNNEL_WINDOW_DAYS = 90

export type BoardStage = {
  id: string
  name: string
  position: number
  stageType: 'open' | 'won' | 'lost'
  /** Soma dos abertos nesta etapa (0 em etapas won/lost). */
  openValue: number
  openCount: number
  /** Média de dias na etapa dos abertos; `null` quando a etapa está vazia. */
  avgDaysInStage: number | null
  /** Conversão vinda da etapa anterior nos últimos 90 dias; `null` sem histórico. */
  entryConversionPct: number | null
  /** Total fechado no mês corrente — só em etapas won/lost. */
  closedThisMonth: number
}

export type PipelineBoardData = {
  stages: BoardStage[]
  deals: BoardDeal[]
  indicators: BoardIndicators
}

const EMPTY_INDICATORS: BoardIndicators = {
  openValue: 0, forecastWeighted: 0, overallConversionPct: null, stalledValue: 0, stalledCount: 0,
}

function startOfLocalMonth(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0)
}

export async function loadPipelineBoardWithClient(
  supabase: SupabaseClient<Database>,
  input: { organizationId: string; pipelineId: string; now?: Date },
): Promise<PipelineBoardData> {
  const { organizationId, pipelineId } = input
  const now = input.now ?? new Date()

  const { data: stagesRaw, error: stagesError } = await supabase
    .from('pipeline_stages')
    .select('id, name, position, stage_type, probability')
    .eq('pipeline_id', pipelineId)
    .order('position')
  if (stagesError) throw stagesError
  if (!stagesRaw || stagesRaw.length === 0) {
    return { stages: [], deals: [], indicators: EMPTY_INDICATORS }
  }

  const { data: dealsRaw, error: dealsError } = await supabase
    .from('deals')
    .select(
      // String literal única (não concatenação): o inferidor de tipos do Supabase-js só
      // reconhece a forma do `select` quando é um literal, senão o retorno vira
      // `GenericStringError` e o `tsc --noEmit` acusa toda propriedade como inexistente.
      'id, title, stage_id, value, probability, expected_close_date, closed_at, owner_id, stage_entered_at, contact_id, contacts(name), companies(name), profiles(full_name, email), deal_tags(tags(id, name, color))',
    )
    .eq('organization_id', organizationId)
    .eq('pipeline_id', pipelineId)
  if (dealsError) throw dealsError

  const stageById = new Map(stagesRaw.map((s) => [s.id, s]))
  const rows = dealsRaw ?? []
  const openRows = rows.filter((r) => stageById.get(r.stage_id)?.stage_type === 'open')
  const openIds = openRows.map((r) => r.id)
  const contactIds = [...new Set(openRows.map((r) => r.contact_id).filter((id): id is string => id !== null))]

  // --- Sinais de atenção: mesmas consultas da Home, mesmo ranqueador. ---
  const activities = openIds.length
    ? (await supabase.from('activities').select('deal_id, occurred_at')
        .in('deal_id', openIds).order('occurred_at', { ascending: false })).data ?? []
    : []
  const latestActivityByDeal = new Map<string, string>()
  for (const a of activities) {
    if (a.deal_id && !latestActivityByDeal.has(a.deal_id)) latestActivityByDeal.set(a.deal_id, a.occurred_at)
  }

  const openTasks = openIds.length
    ? (await supabase.from('tasks').select('id, title, deal_id, due_date')
        .in('deal_id', openIds).eq('status', 'pending')).data ?? []
    : []
  const today = getLocalDateISO(now)
  const overdueDealIds = new Set(
    openTasks.filter((t) => t.deal_id && t.due_date && t.due_date < today).map((t) => t.deal_id as string),
  )
  const upcomingDealIds = new Set(
    openTasks.filter((t) => t.deal_id && t.due_date && t.due_date >= today).map((t) => t.deal_id as string),
  )

  // Próximo passo: a pendente de prazo mais próximo. Sem prazo entra por último —
  // uma tarefa sem data não é o próximo passo enquanto houver uma com data.
  const nextTaskByDeal = new Map<string, BoardDeal['nextTask']>()
  for (const task of [...openTasks].sort((a, b) => {
    if (a.due_date === b.due_date) return a.id.localeCompare(b.id)
    if (!a.due_date) return 1
    if (!b.due_date) return -1
    return a.due_date < b.due_date ? -1 : 1
  })) {
    if (!task.deal_id || nextTaskByDeal.has(task.deal_id)) continue
    nextTaskByDeal.set(task.deal_id, { id: task.id, title: task.title, dueDate: task.due_date })
  }

  const conversations = contactIds.length
    ? (await supabase.from('conversations').select('contact_id, unread_count').in('contact_id', contactIds)).data ?? []
    : []
  const unreadByContact = new Map<string, number>()
  for (const c of conversations) {
    if (!c.contact_id) continue
    unreadByContact.set(c.contact_id, (unreadByContact.get(c.contact_id) ?? 0) + c.unread_count)
  }

  // `rankDealsNeedingAttention` descarta quem não tem razão nenhuma; o quadro
  // precisa de todos os abertos, então o retorno vira um mapa consultado com `?? []`.
  const ranked = rankDealsNeedingAttention(
    openRows.map((r) => ({
      id: r.id, title: r.title, value: r.value, ownerId: r.owner_id,
      expectedCloseDate: r.expected_close_date, stageEnteredAt: r.stage_entered_at,
      latestActivityAt: latestActivityByDeal.get(r.id) ?? null,
      hasOverdueTask: overdueDealIds.has(r.id),
      hasUpcomingTask: upcomingDealIds.has(r.id),
    })),
    now,
  )
  const reasonsByDeal = new Map<string, AttentionReason[]>(ranked.map((r) => [r.deal.id, r.reasons]))

  const deals: BoardDeal[] = openRows.map((r) => {
    const owner = r.profiles as { full_name: string | null; email: string } | null
    const company = r.companies as { name: string } | null
    const contact = r.contacts as { name: string } | null
    return {
      id: r.id,
      title: r.title,
      stageId: r.stage_id,
      clientName: company?.name ?? contact?.name ?? '',
      value: r.value,
      ownerName: owner ? (owner.full_name ?? owner.email) : null,
      stageEnteredAt: r.stage_entered_at,
      reasons: reasonsByDeal.get(r.id) ?? [],
      nextTask: nextTaskByDeal.get(r.id) ?? null,
      unreadCount: r.contact_id ? (unreadByContact.get(r.contact_id) ?? 0) : 0,
      tags: (r.deal_tags ?? []).map((dt: { tags: { id: string; name: string; color: string } }) => dt.tags),
    }
  })

  // --- Funil dos últimos 90 dias, só sobre as etapas abertas. ---
  const openStages = stagesRaw.filter((s) => s.stage_type === 'open')
  const windowStart = new Date(now.getTime() - FUNNEL_WINDOW_DAYS * 86_400_000)
  const history = openStages.length
    ? (await supabase.from('deal_stage_history').select('deal_id, stage_id, entered_at')
        .eq('organization_id', organizationId)
        .in('stage_id', openStages.map((s) => s.id))
        .gte('entered_at', windowStart.toISOString())).data ?? []
    : []
  const funnel = computeFunnel({
    stages: openStages.map((s) => ({ stageId: s.id, stageName: s.name, position: s.position })),
    entries: history.map((h): FunnelEntryRow => ({ dealId: h.deal_id, stageId: h.stage_id, enteredAt: h.entered_at })),
    filters: { period: { start: windowStart, end: now }, previousPeriod: { start: windowStart, end: now }, ownerIds: null, pipelineId, orgWide: true },
  })
  const conversions = stageEntryConversions(funnel)
  const conversionByStageId = new Map(openStages.map((s, i) => [s.id, conversions[i] ?? null]))

  // --- Forecast do mês corrente: dá Em aberto, Previsão e o fechado do mês. ---
  const monthStart = startOfLocalMonth(now)
  const forecast = computeForecast({
    deals: rows.map((r): ForecastDealRow => ({
      id: r.id, value: r.value, ownerId: r.owner_id,
      stageType: stageById.get(r.stage_id)?.stage_type ?? 'open',
      closedAt: r.closed_at, expectedCloseDate: r.expected_close_date,
      probability: r.probability, stageProbability: stageById.get(r.stage_id)?.probability ?? null,
    })),
    filters: { period: { start: monthStart, end: now }, previousPeriod: { start: monthStart, end: now }, ownerIds: null, pipelineId, orgWide: true },
    ownerNames: {},
  })

  const closedThisMonthByStage = new Map<string, number>()
  for (const r of rows) {
    const stage = stageById.get(r.stage_id)
    if (!stage || stage.stage_type === 'open') continue
    if (!r.closed_at || new Date(r.closed_at).getTime() < monthStart.getTime()) continue
    closedThisMonthByStage.set(stage.id, (closedThisMonthByStage.get(stage.id) ?? 0) + (r.value ?? 0))
  }

  const stages: BoardStage[] = stagesRaw.map((s) => {
    const stageDeals = deals.filter((d) => d.stageId === s.id)
    const ages = stageDeals.map((d) => daysSince(d.stageEnteredAt, now))
    return {
      id: s.id,
      name: s.name,
      position: s.position,
      stageType: s.stage_type,
      openValue: stageDeals.reduce((sum, d) => sum + (d.value ?? 0), 0),
      openCount: stageDeals.length,
      avgDaysInStage: ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : null,
      entryConversionPct: conversionByStageId.get(s.id) ?? null,
      closedThisMonth: closedThisMonthByStage.get(s.id) ?? 0,
    }
  })

  return {
    stages,
    deals,
    indicators: computeBoardIndicators({ forecast, funnel, openDeals: deals }),
  }
}
