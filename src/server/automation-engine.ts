import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { AutomationActionType, WalkStep } from '@/lib/automation-graph'
import { walkGraph, type AutomationGraph } from '@/lib/automation-graph'
import { resolveTeamMemberIdsWithClient } from '@/server/teams'

type AutomationRow = Database['public']['Tables']['automations']['Row']

// Válvula de segurança de tamanho pra query de jobs já existentes de uma
// automação (ver comentário em enqueueDealIdleJobs). Não é um filtro de
// recência: um job precisa continuar valendo pra dedup enquanto o
// stage_entered_at do deal correspondente não mudar, não importa a idade do
// job — um deal pode ficar parado por muito tempo (é justamente o caso que
// esse tipo de automação existe pra tratar), então descartar jobs "antigos"
// por created_at arriscaria reprocessar um deal preso há muito tempo e criar
// um automation_jobs duplicado.
const EXISTING_JOBS_FETCH_CAP = 5000

export async function enqueueDealIdleJobs(
  supabase: SupabaseClient<Database>, options: { batchLimit?: number } = {},
): Promise<number> {
  const batchLimit = options.batchLimit ?? 500
  const { data: automations, error } = await supabase
    .from('automations')
    .select('id, organization_id, trigger_config')
    .eq('trigger_type', 'deal_idle')
    .eq('is_active', true)
  if (error) throw new Error('Não foi possível carregar automações deal_idle.')

  let enqueued = 0
  for (const automation of (automations ?? []) as Pick<AutomationRow, 'id' | 'organization_id' | 'trigger_config'>[]) {
    if (enqueued >= batchLimit) break
    const idleDays = Number((automation.trigger_config as { idle_days?: number } | null)?.idle_days ?? 0)
    if (!idleDays) continue

    const cutoff = new Date(Date.now() - idleDays * 86_400_000).toISOString()

    // Busca os deals que esta automação já enfileirou, para excluí-los da query
    // de deals ANTES do LIMIT. Round anterior aplicava essa exclusão DEPOIS do
    // LIMIT, paginando com um teto (maxPages*batchLimit): uma vez que o número
    // de deals elegíveis-mas-já-enfileirados passasse desse teto, toda chamada
    // gastava as páginas inteiras redescobrindo o mesmo prefixo já deduplicado
    // e nunca alcançava backlog novo — um teto silencioso e permanente.
    // Excluindo antes do LIMIT, a query sempre opera sobre "elegível E ainda
    // não enfileirado" e não existe mais teto de progresso.
    //
    // A query em si é limitada por EXISTING_JOBS_FETCH_CAP (não por
    // created_at — ver comentário da constante). Se der erro OU se o
    // resultado bater no cap (não temos garantia de ter visto TODOS os jobs
    // dessa automação), pulamos a automação neste ciclo em vez de prosseguir
    // com um conjunto de exclusão incompleto: é melhor não enfileirar nada
    // dela agora do que arriscar inserir um automation_jobs duplicado com
    // dedup incompleto (pior que o teto que este mecanismo substituiu).
    const { data: existingJobs, error: existingJobsError } = await supabase
      .from('automation_jobs')
      .select('record_id')
      .eq('automation_id', automation.id)
      .limit(EXISTING_JOBS_FETCH_CAP)
    if (existingJobsError) {
      console.error(`[enqueueDealIdleJobs] falha ao carregar jobs existentes da automação ${automation.id}, pulando este ciclo:`, existingJobsError)
      continue
    }
    if ((existingJobs ?? []).length >= EXISTING_JOBS_FETCH_CAP) {
      console.error(`[enqueueDealIdleJobs] automação ${automation.id} tem ${EXISTING_JOBS_FETCH_CAP}+ jobs; dedup incompleto, pulando este ciclo.`)
      continue
    }
    const alreadyQueuedDealIds = [...new Set((existingJobs ?? []).map((j) => j.record_id))]

    let dealsQuery = supabase
      .from('deals')
      .select('id, stage_entered_at')
      .eq('organization_id', automation.organization_id)
      .lt('stage_entered_at', cutoff)
      .order('id', { ascending: true })
      .limit(batchLimit - enqueued)
    if (alreadyQueuedDealIds.length > 0) {
      dealsQuery = dealsQuery.not('id', 'in', `(${alreadyQueuedDealIds.join(',')})`)
    }
    const { data: deals } = await dealsQuery
    if (!deals || deals.length === 0) continue

    // Nenhum filtro extra de dedup aqui: a exclusão acima já garante que
    // nenhum `deal` retornado tem job existente pra esta automação (dado que
    // alreadyQueuedDealIds está completo — ver checagem do cap acima).
    const toInsert = deals.map((deal) => ({
      organization_id: automation.organization_id,
      automation_id: automation.id,
      record_type: 'deal' as const,
      record_id: deal.id,
      trigger_payload: { stage_entered_at: deal.stage_entered_at },
      root_event_id: crypto.randomUUID(),
    }))

    const { data: inserted, error: insertError } = await supabase.from('automation_jobs').insert(toInsert).select('id')
    if (!insertError) enqueued += inserted?.length ?? toInsert.length
  }
  return enqueued
}

export async function enqueueTaskDueNotifications(supabase: SupabaseClient<Database>): Promise<number> {
  const today = new Date().toISOString().slice(0, 10)
  const { data: tasks, error } = await supabase
    .from('tasks')
    .select('id, organization_id, title, owner_id')
    .eq('due_date', today)
    .eq('status', 'pending')
    .not('owner_id', 'is', null)
  if (error) throw new Error('Não foi possível carregar tarefas vencendo hoje.')

  let created = 0
  for (const task of tasks ?? []) {
    const { data: existing } = await supabase
      .from('notifications')
      .select('id')
      .eq('link_record_id', task.id)
      .eq('type', 'task_due')
      .limit(1)
    if (existing && existing.length > 0) continue

    const { error: insertError } = await supabase.from('notifications').insert({
      organization_id: task.organization_id,
      recipient_id: task.owner_id as string,
      type: 'task_due',
      title: `Tarefa vencendo hoje: ${task.title}`,
      link_record_id: task.id,
    })
    if (!insertError) created++
  }
  return created
}

type AutomationRecordType = Database['public']['Enums']['custom_field_entity']

const TABLE_BY_RECORD_TYPE: Record<AutomationRecordType, 'leads' | 'contacts' | 'companies' | 'deals'> = {
  lead: 'leads', contact: 'contacts', company: 'companies', deal: 'deals',
}

export async function loadAutomationRecord(
  supabase: SupabaseClient<Database>, recordType: AutomationRecordType, recordId: string,
): Promise<Record<string, unknown> | null> {
  const table = TABLE_BY_RECORD_TYPE[recordType]
  const { data: row } = await supabase.from(table).select('*').eq('id', recordId).maybeSingle()
  if (!row) return null

  const { data: customValues } = await supabase
    .from('custom_field_values')
    .select('definition_id, value')
    .eq('record_id', recordId)

  const merged: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    merged[`record.${key}`] = value
  }
  for (const cv of customValues ?? []) {
    merged[`custom:${cv.definition_id}`] = cv.value
  }
  return merged
}

export type ActionContext = {
  organizationId: string
  automationId: string
  recordType: AutomationRecordType
  recordId: string
  rootEventId: string
  depth: number
}

export type ExecuteActionResult = { status: 'success' } | { status: 'error'; message: string }

export async function executeAction(
  supabase: SupabaseClient<Database>, ctx: ActionContext, step: WalkStep,
): Promise<ExecuteActionResult> {
  try {
    switch (step.actionType as AutomationActionType) {
      case 'create_task': {
        const p = step.params as { title: string; type: string; dueInDays: number; assigneeId?: string | null }
        const { error } = await supabase.rpc('automation_create_task', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_title: p.title, p_type: p.type as never, p_due_in_days: p.dueInDays, p_assignee_id: p.assigneeId ?? undefined,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'reassign': {
        const p = step.params as { mode: 'fixed' | 'round_robin'; userId?: string; memberIds?: string[]; teamId?: string }
        let memberIds = p.memberIds
        if (p.mode === 'round_robin' && p.teamId && (!memberIds || memberIds.length === 0)) {
          memberIds = await resolveTeamMemberIdsWithClient(supabase, p.teamId)
          if (memberIds.length === 0) {
            return { status: 'error', message: 'A equipe do round-robin não tem membros.' }
          }
        }
        const { error } = await supabase.rpc('automation_reassign', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_node_id: step.nodeId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_mode: p.mode, p_user_id: p.userId ?? undefined, p_member_ids: memberIds ?? undefined,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'move_stage': {
        if (ctx.recordType !== 'deal') throw new Error('A ação "mover etapa" só se aplica a negócios.')
        const p = step.params as { stageId: string; lossReasonId?: string }
        const { error } = await supabase.rpc('automation_move_stage', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_deal_id: ctx.recordId,
          p_stage_id: p.stageId, p_root_event_id: ctx.rootEventId, p_depth: ctx.depth, p_loss_reason_id: p.lossReasonId ?? undefined,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'add_tag':
      case 'remove_tag': {
        const p = step.params as { tagId: string }
        const rpcName = step.actionType === 'add_tag' ? 'automation_add_tag' : 'automation_remove_tag'
        const { error } = await supabase.rpc(rpcName, {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId, p_tag_id: p.tagId,
          p_root_event_id: ctx.rootEventId, p_depth: ctx.depth,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'update_field': {
        const p = step.params as { fieldKey: string; value: unknown }
        const { error } = await supabase.rpc('automation_update_field', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_field_key: p.fieldKey, p_value: p.value as never, p_root_event_id: ctx.rootEventId, p_depth: ctx.depth,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'create_deal': {
        if (ctx.recordType !== 'lead') throw new Error('A ação "criar negócio" só se aplica a fluxos disparados por lead.')
        const p = step.params as { title: string; pipelineId: string; stageId: string }
        const { error } = await supabase.rpc('automation_create_deal', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_lead_id: ctx.recordId,
          p_title: p.title, p_pipeline_id: p.pipelineId, p_stage_id: p.stageId,
          p_root_event_id: ctx.rootEventId, p_depth: ctx.depth,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'log_activity': {
        const p = step.params as { activityType: string; result?: string; observations?: string }
        const { error } = await supabase.rpc('automation_log_activity', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId,
          p_record_type: ctx.recordType, p_record_id: ctx.recordId,
          p_activity_type: p.activityType as never, p_result: p.result ?? undefined, p_observations: p.observations ?? undefined,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      case 'create_alert': {
        const p = step.params as { recipientId: string; title: string; body?: string }
        const { error } = await supabase.rpc('automation_create_alert', {
          p_organization_id: ctx.organizationId, p_automation_id: ctx.automationId, p_recipient_id: p.recipientId,
          p_title: p.title, p_body: p.body ?? undefined, p_record_type: ctx.recordType, p_record_id: ctx.recordId,
        })
        if (error) throw new Error(error.message)
        return { status: 'success' }
      }
      default:
        return { status: 'error', message: `Tipo de ação desconhecido: ${step.actionType}` }
    }
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Erro desconhecido.' }
  }
}

type AutomationJobRow = Database['public']['Tables']['automation_jobs']['Row']
type AutomationRunStatus = Database['public']['Enums']['automation_run_status']

const MAX_CASCADE_DEPTH = 5

async function recordRun(
  supabase: SupabaseClient<Database>, job: AutomationJobRow,
  status: AutomationRunStatus, path: unknown[], error: string | null = null,
) {
  await supabase.from('automation_runs').insert({
    organization_id: job.organization_id, automation_id: job.automation_id, job_id: job.id,
    record_type: job.record_type, record_id: job.record_id, root_event_id: job.root_event_id,
    status, path: path as never, error,
  })
}

export async function processAutomationJob(
  supabase: SupabaseClient<Database>, job: AutomationJobRow,
): Promise<{ status: AutomationRunStatus }> {
  if (job.depth > MAX_CASCADE_DEPTH) {
    await recordRun(supabase, job, 'blocked_depth', [])
    return { status: 'blocked_depth' }
  }

  const { data: alreadySucceeded } = await supabase
    .from('automation_runs')
    .select('id')
    .eq('automation_id', job.automation_id)
    .eq('record_id', job.record_id)
    .eq('root_event_id', job.root_event_id)
    .eq('status', 'success')
    .limit(1)
  if (alreadySucceeded && alreadySucceeded.length > 0) {
    await recordRun(supabase, job, 'skipped_duplicate', [])
    return { status: 'skipped_duplicate' }
  }

  const { data: automation } = await supabase.from('automations').select('*').eq('id', job.automation_id).maybeSingle()
  if (!automation || !automation.is_active) {
    await recordRun(supabase, job, 'error', [], 'Automação não existe mais ou está inativa.')
    return { status: 'error' }
  }

  const record = await loadAutomationRecord(supabase, job.record_type, job.record_id)
  if (!record) {
    await recordRun(supabase, job, 'error', [], 'Registro alvo não existe mais.')
    return { status: 'error' }
  }

  const steps = walkGraph(automation.graph as unknown as AutomationGraph, record)
  const ctx: ActionContext = {
    organizationId: job.organization_id, automationId: job.automation_id,
    recordType: job.record_type, recordId: job.record_id,
    rootEventId: job.root_event_id, depth: job.depth,
  }

  const path: { node_id: string; action_type: string; result: 'success' | 'error' | 'skipped'; detail?: string }[] = []
  const failedNodeIds = new Set<string>()
  for (const step of steps) {
    if (step.parentNodeId && failedNodeIds.has(step.parentNodeId)) {
      failedNodeIds.add(step.nodeId)
      path.push({ node_id: step.nodeId, action_type: step.actionType, result: 'skipped' })
      continue
    }
    const result = await executeAction(supabase, ctx, step)
    if (result.status === 'error') {
      failedNodeIds.add(step.nodeId)
      path.push({ node_id: step.nodeId, action_type: step.actionType, result: 'error', detail: result.message })
    } else {
      path.push({ node_id: step.nodeId, action_type: step.actionType, result: 'success' })
    }
  }

  const firstError = path.find((p) => p.result === 'error')?.detail ?? null
  const finalStatus: AutomationRunStatus = firstError ? 'error' : 'success'
  await recordRun(supabase, job, finalStatus, path, firstError)

  await supabase.from('automations').update({
    run_count: automation.run_count + 1,
    last_run_at: new Date().toISOString(),
    last_error: firstError,
  }).eq('id', automation.id)

  return { status: finalStatus }
}

export async function processAutomationTickWithClient(
  supabase: SupabaseClient<Database>, options: { batchSize?: number } = {},
): Promise<{ processed: number }> {
  const batchSize = options.batchSize ?? 15

  try {
    await enqueueDealIdleJobs(supabase)
  } catch (err) {
    console.error('Falha ao enfileirar jobs de negócio parado:', err)
  }
  try {
    await enqueueTaskDueNotifications(supabase)
  } catch (err) {
    console.error('Falha ao enfileirar notificações de tarefa vencendo:', err)
  }

  const { data: jobs, error: claimError } = await supabase.rpc('automation_claim_jobs', { p_limit: batchSize })
  if (claimError) throw new Error(`Não foi possível reivindicar jobs pendentes: ${claimError.message}`)

  let processed = 0
  for (const job of jobs ?? []) {
    try {
      const result = await processAutomationJob(supabase, job)
      const terminalStatus = result.status === 'success' || result.status === 'error' ? 'done' : result.status
      await supabase.from('automation_jobs').update({ status: terminalStatus as never }).eq('id', job.id)
    } catch {
      const attempts = job.attempts + 1
      if (attempts < 3) {
        await supabase.from('automation_jobs').update({
          status: 'pending', attempts, run_after: new Date(Date.now() + 2 * 60_000).toISOString(),
        }).eq('id', job.id)
      } else {
        await supabase.from('automation_jobs').update({ status: 'failed', attempts }).eq('id', job.id)
        const { data: automation } = await supabase.from('automations').select('created_by').eq('id', job.automation_id).maybeSingle()
        if (automation?.created_by) {
          await supabase.rpc('automation_create_alert', {
            p_organization_id: job.organization_id, p_automation_id: job.automation_id, p_recipient_id: automation.created_by,
            p_title: 'Uma automação falhou repetidamente', p_type: 'automation_failed',
          })
        }
      }
    }
    processed++
  }

  return { processed }
}
