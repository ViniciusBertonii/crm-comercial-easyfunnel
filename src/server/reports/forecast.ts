import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters } from '@/lib/reports/shared'
import { fetchAllRows } from '@/server/reports/pagination'
import {
  computeForecast,
  type ForecastDealRow,
  type ForecastResult,
} from '@/lib/reports/forecast'

/**
 * Carga server-side do relatório de forecast / previsão de vendas (Fase 7 — Task 23 / §44).
 *
 * Helper de servidor puro o suficiente para teste de integração (sem `'use server'`,
 * pode `throw` como qualquer `*WithClient`). O RLS do Postgres é o mecanismo de
 * isolamento multi-tenant; ainda assim todo SELECT carrega
 * `.eq('organization_id', organizationId)` (ou o join equivalente) — defesa em
 * profundidade e correto quando o viewer pertence a duas organizações.
 *
 * Quais negócios: forecast é FORWARD-LOOKING, então entram
 *   (a) TODOS os negócios atualmente em etapa `open` (qualquer idade —
 *       `filters.period` NÃO limita os abertos); e
 *   (b) os negócios `won` com `closed_at` dentro de `filters.period`.
 * Duas queries simples + merge/dedupe por `id` (mesmo padrão de `dashboard.ts` —
 * o `.or()` com faixas de data aninhadas é a parte frágil do PostgREST, então
 * NÃO o usamos). `computeForecast` refaz os filtros por `stageType`/período, o
 * merge só mantém o payload enxuto.
 *
 * `filters.pipelineId` (coluna direta de `deals`) e `filters.ownerIds`
 * (`.in('owner_id', ...)`, seguro com o sentinela nil-uuid) aplicam-se aos dois
 * lados. `filters.period` NÃO se aplica aos abertos, só ao branch `won`.
 *
 * `ownerNames`: `memberships` join `profiles` da org → `Record<userId, full_name ?? email>`,
 * restrito a `filters.ownerIds` quando presente (igual `sellers.ts`/`losses.ts`), senão
 * cobre todos os membros da org (para `byOwner` rotular qualquer dono). Donos
 * fora do mapa (ex.: ex-membro) já têm fallback em `computeForecast`.
 */

type DealJoinRow = {
  id: string
  value: number | null
  owner_id: string | null
  closed_at: string | null
  expected_close_date: string | null
  probability: number | null
  stage_id: string
  pipeline_stages: {
    stage_type: 'open' | 'won' | 'lost'
    probability: number | null
    pipeline_id: string
  } | null
}

const DEAL_SELECT =
  'id, value, owner_id, closed_at, expected_close_date, probability, stage_id, pipeline_stages!inner(stage_type, probability, pipeline_id)'

function toDealRow(row: DealJoinRow): ForecastDealRow {
  return {
    id: row.id,
    value: row.value,
    ownerId: row.owner_id,
    stageType: row.pipeline_stages?.stage_type ?? 'open',
    closedAt: row.closed_at,
    expectedCloseDate: row.expected_close_date,
    probability: row.probability,
    stageProbability: row.pipeline_stages?.probability ?? null,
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

export async function fetchOwnerNames(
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

export async function getForecastReportWithClient(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<ForecastResult> {
  const { period } = filters

  const [openRows, wonRows, ownerNames] = await Promise.all([
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .eq('pipeline_stages.stage_type', 'open')
        .order('id', { ascending: true }),
    ),
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .eq('pipeline_stages.stage_type', 'won')
        .gte('closed_at', period.start.toISOString())
        .lte('closed_at', period.end.toISOString())
        .order('id', { ascending: true }),
    ),
    fetchOwnerNames(supabase, filters, organizationId),
  ])

  const byId = new Map<string, ForecastDealRow>()
  for (const raw of [
    ...(openRows as unknown as DealJoinRow[]),
    ...(wonRows as unknown as DealJoinRow[]),
  ]) {
    if (!byId.has(raw.id)) byId.set(raw.id, toDealRow(raw))
  }

  return computeForecast({ deals: [...byId.values()], filters, ownerNames })
}
