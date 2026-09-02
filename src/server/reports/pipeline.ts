import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters } from '@/lib/reports/shared'
import {
  computePipeline,
  type PipelineHistoryRow,
  type PipelineOpenDealRow,
  type PipelineResult,
} from '@/lib/reports/pipeline'

/**
 * Carga server-side do relatório de pipeline analytics (Fase 7 — Task 21 / §43).
 *
 * Helper de servidor puro o suficiente para teste de integração (sem `'use server'`,
 * pode `throw` como qualquer `*WithClient`). O RLS do Postgres é o mecanismo de
 * isolamento multi-tenant; ainda assim todo SELECT carrega
 * `.eq('organization_id', organizationId)` (ou o join equivalente) — defesa em
 * profundidade e correto quando o viewer pertence a duas organizações.
 *
 * SNAPSHOT — `filters.period` NÃO é aplicado. O relatório mostra o estado ATUAL do
 * pipeline (negócios abertos agora) somado à duração média HISTÓRICA (all-time) de
 * cada etapa, calculada a partir dos intervalos fechados de `deal_stage_history`.
 * Só os filtros de dono (`filters.ownerIds`) e de pipeline (`filters.pipelineId`)
 * se aplicam; `filters.period` / `filters.previousPeriod` são ignorados de propósito.
 *
 * `deal_stage_history` é buscado via join `deals!inner(pipeline_id, owner_id,
 * organization_id)` — mesmo padrão de `funnel.ts`: a tabela já tem
 * `organization_id` próprio (filtrado direto) e o join permite filtrar por
 * `pipeline_id` / `owner_id` do lado dos negócios sem materializar a lista de ids
 * em JS. O PostgREST desta base aceita `.eq()` / `.in()` em coluna de tabela
 * juntada (mesmo padrão de `dashboard.ts` com `pipeline_stages!inner`).
 */

type OpenDealJoinRow = {
  id: string
  value: number | null
  stage_id: string
  stage_entered_at: string
}

type HistoryJoinRow = {
  stage_id: string
  duration_seconds: number | null
  deals: { pipeline_id: string; owner_id: string | null; organization_id: string } | null
}

async function resolvePipelineId(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<string | null> {
  if (filters.pipelineId) return filters.pipelineId
  const { data, error } = await supabase
    .from('pipelines')
    .select('id')
    .eq('organization_id', organizationId)
    .order('created_at')
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data?.id ?? null
}

export async function getPipelineReportWithClient(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<PipelineResult> {
  const now = new Date()
  const pipelineId = await resolvePipelineId(supabase, filters, organizationId)
  if (!pipelineId) return computePipeline({ stages: [], openDeals: [], history: [], now })

  const { data: stageRows, error: stageError } = await supabase
    .from('pipeline_stages')
    .select('id, name, position, stage_type')
    .eq('pipeline_id', pipelineId)
    .order('position')
  if (stageError) throw stageError

  // Passa TODAS as etapas — `computePipeline` filtra para `open` sozinho.
  const stages = (stageRows ?? []).map((s) => ({
    stageId: s.id,
    stageName: s.name,
    position: s.position,
    stageType: s.stage_type as 'open' | 'won' | 'lost',
  }))

  // Negócios abertos ATUAIS do pipeline (snapshot — sem filtro de período).
  let dealsQuery = supabase
    .from('deals')
    .select('id, value, stage_id, stage_entered_at, pipeline_stages!inner(stage_type)')
    .eq('organization_id', organizationId)
    .eq('pipeline_id', pipelineId)
    .eq('pipeline_stages.stage_type', 'open')
  if (filters.ownerIds) dealsQuery = dealsQuery.in('owner_id', filters.ownerIds)

  const { data: dealRows, error: dealsError } = await dealsQuery
  if (dealsError) throw dealsError

  const openDeals: PipelineOpenDealRow[] = ((dealRows ?? []) as unknown as OpenDealJoinRow[]).map(
    (row) => ({
      id: row.id,
      value: row.value,
      stageId: row.stage_id,
      stageEnteredAt: row.stage_entered_at,
    }),
  )

  // Intervalos FECHADOS de `deal_stage_history` (all-time — sem filtro de período).
  let historyQuery = supabase
    .from('deal_stage_history')
    .select('stage_id, duration_seconds, deals!inner(pipeline_id, owner_id, organization_id)')
    .eq('organization_id', organizationId)
    .eq('deals.organization_id', organizationId)
    .eq('deals.pipeline_id', pipelineId)
    .not('left_at', 'is', null)
  if (filters.ownerIds) historyQuery = historyQuery.in('deals.owner_id', filters.ownerIds)

  const { data: historyRows, error: historyError } = await historyQuery
  if (historyError) throw historyError

  const history: PipelineHistoryRow[] = ((historyRows ?? []) as unknown as HistoryJoinRow[]).map(
    (row) => ({ stageId: row.stage_id, durationSeconds: row.duration_seconds }),
  )

  return computePipeline({ stages, openDeals, history, now })
}
