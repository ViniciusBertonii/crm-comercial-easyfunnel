import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters } from '@/lib/reports/shared'
import {
  computeSellers,
  type SellersActivityRow,
  type SellersDealRow,
  type SellersResult,
} from '@/lib/reports/sellers'
import { fetchAllRows } from '@/server/reports/pagination'
import { getLocalDateISO } from '@/lib/dates'
import { listActiveUserGoalsWithClient, computeGoalProgressWithClient, type GoalRow } from '@/server/goals'

/**
 * Carga server-side do relatório de performance de vendedores (Fase 7 — Task 25 / §45).
 *
 * Helper de servidor puro o suficiente para teste de integração (sem `'use server'`,
 * pode `throw` como qualquer `*WithClient`). O RLS do Postgres é o mecanismo de
 * isolamento multi-tenant; ainda assim todo SELECT carrega
 * `.eq('organization_id', organizationId)` (ou o join equivalente) — defesa em
 * profundidade e correto quando o viewer pertence a duas organizações.
 *
 * Quais negócios (mesmo padrão de `forecast.ts` — duas queries + merge/dedupe por
 * `id`, o `.or()` aninhado do PostgREST é frágil):
 *   (a) TODOS os negócios em etapa `open` (qualquer idade — `filters.period` NÃO
 *       limita os abertos: `opportunities`/`pipelineValue` são snapshot); e
 *   (b) os negócios `won`/`lost` com `closed_at` dentro de `filters.period`.
 * `computeSellers` refaz os filtros por `stageType`/período; o merge só mantém o
 * payload enxuto.
 *
 * `ownerNames`: `memberships` join `profiles` da org → `Record<userId, full_name ?? email>`.
 * Se `filters.ownerIds` é não-nulo (papel vendedor/sdr, ou filtro de dono/equipe),
 * o mapa é restrito a esses ids — assim o relatório de um vendedor mostra só a
 * própria linha e um filtro de equipe só as linhas da equipe. Se é `null`, cobre
 * todos os membros da org.
 */

export type SellersRowWithGoal = SellersResult['rows'][number] & { goalPct: number | null }
export type SellersResultWithGoals = { rows: SellersRowWithGoal[] }

type DealJoinRow = {
  id: string
  value: number | null
  owner_id: string | null
  created_at: string
  closed_at: string | null
  pipeline_stages: {
    stage_type: 'open' | 'won' | 'lost'
    pipeline_id: string
  } | null
}

const DEAL_SELECT =
  'id, value, owner_id, created_at, closed_at, pipeline_stages!inner(stage_type, pipeline_id)'

function toDealRow(row: DealJoinRow): SellersDealRow {
  return {
    ownerId: row.owner_id,
    value: row.value,
    stageType: row.pipeline_stages?.stage_type ?? 'open',
    createdAt: row.created_at,
    closedAt: row.closed_at,
  }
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

async function fetchActivities(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<SellersActivityRow[]> {
  const rows = await fetchAllRows(() => {
    let query = supabase
      .from('activities')
      .select('owner_id, occurred_at')
      .eq('organization_id', organizationId)
      .gte('occurred_at', filters.period.start.toISOString())
      .lte('occurred_at', filters.period.end.toISOString())
      .order('id', { ascending: true })
    if (filters.ownerIds) query = query.in('owner_id', filters.ownerIds)
    return query
  })
  return rows.map((row) => ({ ownerId: row.owner_id, occurredAt: row.occurred_at }))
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

export async function getSellersReportWithClient(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<SellersResultWithGoals> {
  const { period } = filters

  const [openRows, closedRows, activities, ownerNames] = await Promise.all([
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .eq('pipeline_stages.stage_type', 'open')
        .order('id', { ascending: true }),
    ),
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .in('pipeline_stages.stage_type', ['won', 'lost'])
        .gte('closed_at', period.start.toISOString())
        .lte('closed_at', period.end.toISOString())
        .order('id', { ascending: true }),
    ),
    fetchActivities(supabase, filters, organizationId),
    fetchOwnerNames(supabase, filters, organizationId),
  ])

  const byId = new Map<string, SellersDealRow>()
  for (const raw of [
    ...(openRows as unknown as DealJoinRow[]),
    ...(closedRows as unknown as DealJoinRow[]),
  ]) {
    if (!byId.has(raw.id)) byId.set(raw.id, toDealRow(raw))
  }

  const result = computeSellers({ deals: [...byId.values()], activities, ownerNames, filters })

  const today = getLocalDateISO()
  const activeGoals = await listActiveUserGoalsWithClient(supabase, organizationId, today)
  const goalByOwnerId = new Map<string, GoalRow>()
  for (const goal of activeGoals) {
    if (goal.userId && !goalByOwnerId.has(goal.userId)) goalByOwnerId.set(goal.userId, goal)
  }

  const rows = await Promise.all(
    result.rows.map(async (row) => {
      const goal = row.ownerId ? goalByOwnerId.get(row.ownerId) : undefined
      if (!goal) return { ...row, goalPct: null }
      const progress = await computeGoalProgressWithClient(supabase, goal)
      return { ...row, goalPct: progress.pct }
    }),
  )

  return { rows }
}
