import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ReportFilters } from '@/lib/reports/shared'
import {
  computeFunnel,
  type FunnelEntryRow,
  type FunnelResult,
  type FunnelStageRow,
} from '@/lib/reports/funnel'
import { fetchAllRows } from '@/server/reports/pagination'

/**
 * Carga server-side do relatório de funil de conversão (Fase 7 — Task 19 / §42).
 *
 * Helper de servidor puro o suficiente para teste de integração (sem `'use server'`,
 * pode `throw` como qualquer `*WithClient`). O RLS do Postgres é o mecanismo de
 * isolamento multi-tenant; ainda assim todo SELECT carrega
 * `.eq('organization_id', organizationId)` (defesa em profundidade + correto
 * quando o viewer pertence a 2 organizações).
 *
 * Estratégia de fetch de `deal_stage_history` — join `deals!inner`:
 * a tabela já tem `organization_id` próprio (filtrado direto), e o join
 * `deals!inner(pipeline_id, owner_id, organization_id)` permite filtrar por
 * `pipeline_id` / `owner_id` do lado dos negócios sem materializar a lista de
 * ids em JS nem chunkar `.in(...)`. O PostgREST desta base aceita `.eq()` /
 * `.in()` em coluna de tabela juntada (mesmo padrão de `dashboard.ts` com
 * `pipeline_stages!inner`).
 *
 * O filtro de etapas `lost` acontece AQUI: a Task 18 (`computeFunnel`) não
 * filtra por `stage_type` — recebe só as etapas que devem compor o funil.
 *
 * Dois filtros de `lost` distintos, propositais: `stages` usa o `stage_type`
 * ATUAL de `pipeline_stages` (decide se a etapa aparece no funil hoje); a
 * query de `deal_stage_history` usa `stage_type` CONGELADO na própria linha
 * (decide se aquele evento passado deve contar) — consistente com
 * `losses.ts`. Uma etapa reconfigurada de `lost` para `open` depois do fato
 * não deve "resgatar" entradas antigas que, no momento em que aconteceram,
 * eram de uma etapa perdida.
 */

type HistoryJoinRow = {
  deal_id: string
  stage_id: string
  entered_at: string
  stage_type: 'open' | 'won' | 'lost'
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

export async function getFunnelReportWithClient(
  supabase: SupabaseClient<Database>,
  filters: ReportFilters,
  organizationId: string,
): Promise<FunnelResult> {
  const pipelineId = await resolvePipelineId(supabase, filters, organizationId)
  if (!pipelineId) return { steps: [] }

  const stageRows = await fetchAllRows(() =>
    supabase
      .from('pipeline_stages')
      .select('id, name, position, stage_type')
      .eq('pipeline_id', pipelineId)
      .order('position', { ascending: true })
      .order('id', { ascending: true }),
  )

  const stages: FunnelStageRow[] = stageRows
    .filter((s) => s.stage_type !== 'lost')
    .map((s) => ({ stageId: s.id, stageName: s.name, position: s.position }))
  if (stages.length === 0) return { steps: [] }

  const { period } = filters
  const historyRows = await fetchAllRows(() => {
    let query = supabase
      .from('deal_stage_history')
      .select(
        'deal_id, stage_id, entered_at, stage_type, deals!inner(pipeline_id, owner_id, organization_id)',
      )
      .eq('organization_id', organizationId)
      .eq('deals.organization_id', organizationId)
      .eq('deals.pipeline_id', pipelineId)
      .neq('stage_type', 'lost')
      .gte('entered_at', period.start.toISOString())
      .lte('entered_at', period.end.toISOString())
      .order('id', { ascending: true })
    if (filters.ownerIds) query = query.in('deals.owner_id', filters.ownerIds)
    return query
  })

  const entries: FunnelEntryRow[] = (historyRows as unknown as HistoryJoinRow[]).map((row) => ({
    dealId: row.deal_id,
    stageId: row.stage_id,
    enteredAt: row.entered_at,
  }))

  return computeFunnel({ stages, entries, filters })
}
