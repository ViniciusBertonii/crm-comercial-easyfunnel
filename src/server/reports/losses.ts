import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters } from '@/lib/reports/shared'
import {
  computeLosses,
  type LossesDealRow,
  type LossesResult,
} from '@/lib/reports/losses'
import { fetchAllRows } from '@/server/reports/pagination'

/**
 * Carga server-side do relatório de motivos de perda (Fase 7 — Task 29 / §47).
 *
 * Helper de servidor puro o suficiente para teste de integração (sem `'use server'`,
 * pode `throw` como qualquer `*WithClient`). O RLS do Postgres é o mecanismo de
 * isolamento multi-tenant; ainda assim todo SELECT carrega
 * `.eq('organization_id', organizationId)` (ou o join equivalente) — defesa em
 * profundidade e correto quando o viewer pertence a duas organizações.
 *
 * Padrão de `sellers.ts`/`sources.ts`: `scopedDeals` já limitado a
 * tenant/pipeline/donos + queries auxiliares para rótulos.
 *
 * `priorStageName` (a etapa aberta/ganha de onde o negócio saiu para perdido):
 * para cada negócio perdido, olha `deal_stage_history` e pega o `stage_id` da
 * ÚLTIMA linha com `stage_type != 'lost'` (por `entered_at`), depois resolve o
 * `name` da etapa. Sem nenhuma linha assim (negócio criado direto em etapa
 * perdida ou histórico ausente) → `null`, e `computeLosses` mapeia para
 * 'Etapa não registrada'. Feito em lote: um SELECT de `deal_stage_history` para
 * todos os ids (chunkado) + um SELECT de `pipeline_stages` da org.
 */

type LostDealJoinRow = {
  id: string
  loss_reason_id: string | null
  value: number | null
  owner_id: string | null
  closed_at: string | null
  pipeline_stages: {
    stage_type: 'open' | 'won' | 'lost'
    pipeline_id: string
  } | null
}

type HistoryRow = {
  deal_id: string
  stage_id: string
  entered_at: string
  stage_type: 'open' | 'won' | 'lost'
}

const DEAL_SELECT =
  'id, loss_reason_id, value, owner_id, closed_at, pipeline_stages!inner(stage_type, pipeline_id)'

/** Tamanho de chunk para `.in('deal_id', ...)` — evita URL/filtro gigante no PostgREST. */
const IN_CHUNK = 200

async function fetchLostDeals(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<LostDealJoinRow[]> {
  const { period } = filters
  const rows = await fetchAllRows(() => {
    let query = supabase
      .from('deals')
      .select(DEAL_SELECT)
      .eq('organization_id', organizationId)
      .eq('pipeline_stages.stage_type', 'lost')
      .gte('closed_at', period.start.toISOString())
      .lte('closed_at', period.end.toISOString())
      .order('id', { ascending: true })
    if (filters.pipelineId) query = query.eq('pipeline_id', filters.pipelineId)
    if (filters.ownerIds) query = query.in('owner_id', filters.ownerIds)
    return query
  })
  return rows as unknown as LostDealJoinRow[]
}

async function fetchReasonLabels(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<Record<string, string>> {
  const data = await fetchAllRows(() =>
    supabase
      .from('loss_reasons')
      .select('id, label')
      .eq('organization_id', organizationId)
      .order('id', { ascending: true }),
  )

  const labels: Record<string, string> = {}
  for (const row of data) labels[row.id] = row.label
  return labels
}

async function fetchOwnerNames(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<Record<string, string>> {
  const data = await fetchAllRows(() => {
    let query = supabase
      .from('memberships')
      .select('user_id, profiles(full_name, email)')
      .eq('organization_id', organizationId)
      .order('id', { ascending: true })
    if (filters.ownerIds) query = query.in('user_id', filters.ownerIds)
    return query
  })

  const names: Record<string, string> = {}
  for (const row of data) {
    const profile = row.profiles as { full_name: string | null; email: string | null } | null
    const label = profile?.full_name ?? profile?.email
    if (label) names[row.user_id] = label
  }
  return names
}

async function fetchStageHistory(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  dealIds: string[],
): Promise<HistoryRow[]> {
  const rows: HistoryRow[] = []
  for (let i = 0; i < dealIds.length; i += IN_CHUNK) {
    const chunk = dealIds.slice(i, i + IN_CHUNK)
    const chunkRows = await fetchAllRows(() =>
      supabase
        .from('deal_stage_history')
        .select('deal_id, stage_id, entered_at, stage_type')
        .eq('organization_id', organizationId)
        .in('deal_id', chunk)
        .order('id', { ascending: true }),
    )
    rows.push(...(chunkRows as HistoryRow[]))
  }
  return rows
}

async function fetchStageNames(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<Record<string, string>> {
  const data = await fetchAllRows(() =>
    supabase
      .from('pipeline_stages')
      .select('id, name, pipelines!inner(organization_id)')
      .eq('pipelines.organization_id', organizationId)
      .order('id', { ascending: true }),
  )

  const names: Record<string, string> = {}
  for (const row of data as { id: string; name: string }[]) {
    names[row.id] = row.name
  }
  return names
}

/** `stage_id` da última linha (por `entered_at`) com `stage_type != 'lost'`; null se não houver. */
function priorStageIdOf(history: HistoryRow[]): string | null {
  const nonLost = history
    .filter((r) => r.stage_type !== 'lost')
    .sort((a, b) => a.entered_at.localeCompare(b.entered_at))
  return nonLost.length > 0 ? nonLost[nonLost.length - 1].stage_id : null
}

export async function getLossesReportWithClient(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<LossesResult> {
  const lostDealRows = await fetchLostDeals(supabase, filters, organizationId)
  const dealIds = lostDealRows.map((d) => d.id)

  const [reasonLabels, ownerNames, history, stageNames] = await Promise.all([
    fetchReasonLabels(supabase, organizationId),
    fetchOwnerNames(supabase, filters, organizationId),
    dealIds.length > 0
      ? fetchStageHistory(supabase, organizationId, dealIds)
      : Promise.resolve<HistoryRow[]>([]),
    dealIds.length > 0
      ? fetchStageNames(supabase, organizationId)
      : Promise.resolve<Record<string, string>>({}),
  ])

  const historyByDeal = new Map<string, HistoryRow[]>()
  for (const row of history) {
    const arr = historyByDeal.get(row.deal_id)
    if (arr) arr.push(row)
    else historyByDeal.set(row.deal_id, [row])
  }

  const lostDeals: LossesDealRow[] = lostDealRows.map((deal) => {
    const priorStageId = priorStageIdOf(historyByDeal.get(deal.id) ?? [])
    const priorStageName = priorStageId ? (stageNames[priorStageId] ?? null) : null
    return {
      id: deal.id,
      lossReasonId: deal.loss_reason_id,
      value: deal.value,
      ownerId: deal.owner_id,
      closedAt: deal.closed_at,
      priorStageName,
    }
  })

  return computeLosses({ lostDeals, reasonLabels, ownerNames, filters })
}
