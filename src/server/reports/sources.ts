import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters } from '@/lib/reports/shared'
import {
  computeSources,
  type SourcesLeadRow,
  type SourcesDealRow,
  type SourcesResult,
} from '@/lib/reports/sources'
import { fetchAllRows } from '@/server/reports/pagination'

/**
 * Carga server-side do relatório de origens (Fase 7 — Task 27 / §46).
 *
 * Helper de servidor puro o suficiente para teste de integração (sem `'use server'`,
 * pode `throw` como qualquer `*WithClient`). O RLS do Postgres é o mecanismo de
 * isolamento multi-tenant; ainda assim todo SELECT carrega
 * `.eq('organization_id', organizationId)` (ou o join equivalente) — defesa em
 * profundidade e correto quando o viewer pertence a duas organizações.
 *
 * Segue o padrão de `sellers.ts`: helper `scopedDeals` já limitado a
 * tenant/pipeline/donos + duas queries de `deals` com merge/dedupe por `id`
 * (o `.or()` aninhado do PostgREST sobre coluna joinada é frágil).
 *
 * Quais negócios entram no payload:
 *   (a) os criados dentro de `filters.period` (viram `opportunities`); e
 *   (b) os `won` com `closed_at` dentro de `filters.period` (viram `won`/`revenue`,
 *       podem ter sido criados antes do período).
 * `computeSources` refaz os filtros por janela temporal; o merge só mantém o
 * payload enxuto.
 *
 * NOTA: a tabela `leads` NÃO tem `pipeline_id` — o filtro de pipeline
 * (`filters.pipelineId`) só se aplica aos `deals`. Os leads são escopados apenas
 * por organização, dono e período.
 */

type LeadJoinRow = {
  source: string | null
  campaign: string | null
  created_at: string
}

type DealJoinRow = {
  id: string
  source: string | null
  value: number | null
  created_at: string
  closed_at: string | null
  pipeline_stages: {
    stage_type: 'open' | 'won' | 'lost'
    pipeline_id: string
  } | null
}

const DEAL_SELECT =
  'id, source, value, created_at, closed_at, pipeline_stages!inner(stage_type, pipeline_id)'

function toDealRow(row: DealJoinRow): SourcesDealRow {
  return {
    source: row.source,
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

async function fetchLeads(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<SourcesLeadRow[]> {
  const { period } = filters
  const rows = await fetchAllRows(() => {
    let query = supabase
      .from('leads')
      .select('source, campaign, created_at')
      .eq('organization_id', organizationId)
      .gte('created_at', period.start.toISOString())
      .lte('created_at', period.end.toISOString())
      .order('id', { ascending: true })
    if (filters.ownerIds) query = query.in('owner_id', filters.ownerIds)
    return query
  })
  return (rows as LeadJoinRow[]).map((row) => ({
    source: row.source,
    campaign: row.campaign,
    createdAt: row.created_at,
  }))
}

export async function getSourcesReportWithClient(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<SourcesResult> {
  const { period } = filters

  const [leads, createdRows, wonRows] = await Promise.all([
    fetchLeads(supabase, filters, organizationId),
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .gte('created_at', period.start.toISOString())
        .lte('created_at', period.end.toISOString())
        .order('id', { ascending: true }),
    ),
    fetchAllRows(() =>
      scopedDeals(supabase, filters, organizationId)
        .eq('pipeline_stages.stage_type', 'won')
        .gte('closed_at', period.start.toISOString())
        .lte('closed_at', period.end.toISOString())
        .order('id', { ascending: true }),
    ),
  ])

  const byId = new Map<string, SourcesDealRow>()
  for (const raw of [
    ...(createdRows as unknown as DealJoinRow[]),
    ...(wonRows as unknown as DealJoinRow[]),
  ]) {
    if (!byId.has(raw.id)) byId.set(raw.id, toDealRow(raw))
  }

  return computeSources({ leads, deals: [...byId.values()], filters })
}
