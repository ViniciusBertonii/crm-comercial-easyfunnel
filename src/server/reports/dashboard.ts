import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters, ReportPeriod } from '@/lib/reports/shared'
import {
  computeDashboard,
  type DashboardActivityRow,
  type DashboardDealRow,
  type DashboardResult,
} from '@/lib/reports/dashboard'
import { fetchAllRows } from '@/server/reports/pagination'

/**
 * Carga server-side do relatório dashboard comercial (Fase 7 — Task 17).
 *
 * Helper de servidor puro o suficiente para teste de integração (sem `'use server'`,
 * pode `throw` como qualquer `*WithClient`). O RLS do Postgres é o mecanismo de
 * isolamento multi-tenant; ainda assim filtramos `organization_id` explicitamente
 * (defesa em profundidade + correto quando o viewer pertence a 2 organizações).
 *
 * Estratégia de SELECT dos negócios (o `.or()` com faixas de data aninhadas é a
 * parte frágil do PostgREST, então NÃO o usamos): três queries simples + merge em
 * JS, deduplicadas por `id`:
 *   (a) negócios com `created_at` dentro do período;
 *   (b) negócios com `closed_at` dentro do período;
 *   (c) snapshot de todos os negócios atualmente em etapa `open` (qualquer idade) —
 *       cobre `pipelineValue` / `weightedForecast` de abertos antigos.
 * O período anterior dispensa (c): só (a) + (b) no range de `previousPeriod`.
 *
 * A Task 16 (`computeDashboard`) é robusta a linhas fora do range (refiltra por
 * `inPeriod`), mas o clamp aqui mantém o payload enxuto — carry-forward da Task 9:
 * os `bucketBy*` descartam silenciosamente linhas fora do range.
 */

type DealJoinRow = {
  id: string
  value: number | null
  created_at: string
  closed_at: string | null
  probability: number | null
  stage_id: string
  pipeline_stages: {
    stage_type: 'open' | 'won' | 'lost'
    probability: number | null
    pipeline_id: string
  } | null
}

const DEAL_SELECT =
  'id, value, created_at, closed_at, probability, stage_id, pipeline_stages!inner(stage_type, probability, pipeline_id)'

function toDealRow(row: DealJoinRow): DashboardDealRow {
  return {
    id: row.id,
    value: row.value,
    createdAt: row.created_at,
    closedAt: row.closed_at,
    stageType: row.pipeline_stages?.stage_type ?? 'open',
    probability: row.probability,
    stageProbability: row.pipeline_stages?.probability ?? null,
  }
}

function dedupeById(rows: DashboardDealRow[]): DashboardDealRow[] {
  const byId = new Map<string, DashboardDealRow>()
  for (const row of rows) if (!byId.has(row.id)) byId.set(row.id, row)
  return [...byId.values()]
}

/** Query de `deals` já limitada ao tenant / pipeline / donos do filtro. */
function scopedDeals(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
) {
  let query = supabase.from('deals').select(DEAL_SELECT).eq('organization_id', organizationId)
  if (filters.pipelineId) query = query.eq('pipeline_id', filters.pipelineId)
  if (filters.ownerIds) query = query.in('owner_id', filters.ownerIds)
  return query
}

async function fetchPeriodDeals(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
  period: ReportPeriod,
  includeOpenSnapshot: boolean,
): Promise<DashboardDealRow[]> {
  const startISO = period.start.toISOString()
  const endISO = period.end.toISOString()

  const pages = [
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .gte('created_at', startISO)
        .lte('created_at', endISO)
        .order('id', { ascending: true }),
    ),
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .gte('closed_at', startISO)
        .lte('closed_at', endISO)
        .order('id', { ascending: true }),
    ),
  ]
  if (includeOpenSnapshot) {
    pages.push(
      fetchAllRows(() =>
        scopedDeals(supabase, filters, organizationId)
          .eq('pipeline_stages.stage_type', 'open')
          .order('id', { ascending: true }),
      ),
    )
  }

  const results = await Promise.all(pages)
  const rows: DashboardDealRow[] = []
  for (const page of results) {
    for (const row of page as unknown as DealJoinRow[]) rows.push(toDealRow(row))
  }
  return dedupeById(rows)
}

async function fetchActivities(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
  period: ReportPeriod,
): Promise<DashboardActivityRow[]> {
  const rows = await fetchAllRows(() => {
    let query = supabase
      .from('activities')
      .select('id, occurred_at')
      .eq('organization_id', organizationId)
      .gte('occurred_at', period.start.toISOString())
      .lte('occurred_at', period.end.toISOString())
      .order('id', { ascending: true })
    if (filters.ownerIds) query = query.in('owner_id', filters.ownerIds)
    return query
  })
  return rows.map((a) => ({ id: a.id, occurredAt: a.occurred_at }))
}

export async function getDashboardReportWithClient(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<DashboardResult> {
  const [currentDeals, previousDeals, currentActivities, previousActivities] = await Promise.all([
    fetchPeriodDeals(supabase, filters, organizationId, filters.period, true),
    fetchPeriodDeals(supabase, filters, organizationId, filters.previousPeriod, false),
    fetchActivities(supabase, filters, organizationId, filters.period),
    fetchActivities(supabase, filters, organizationId, filters.previousPeriod),
  ])

  return computeDashboard({
    current: { deals: currentDeals, activities: currentActivities },
    previous: { deals: previousDeals, activities: previousActivities },
    filters,
  })
}
