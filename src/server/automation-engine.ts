import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { AutomationActionType, WalkStep } from '@/lib/automation-graph'
import { walkGraph, type AutomationGraph } from '@/lib/automation-graph'
import { resolveTeamMemberIdsWithClient } from '@/server/teams'
import { getLocalDateISO } from '@/lib/dates'
import { advanceEnrollmentWithClient } from '@/server/automation-enrollments'

type AutomationRow = Database['public']['Tables']['automations']['Row']

export async function enqueueDealIdleJobs(
  supabase: SupabaseClient<Database>,
  // `organizationId` é OPCIONAL e default global (undefined) — o cron de produção continua
  // varrendo todas as organizações numa passada. Existe para que os testes de integração possam
  // processar só a própria fila: sem isso, arquivos rodando em paralelo consumiam os jobs uns dos
  // outros e as asserções sobre o contador de retorno eram não-determinísticas.
  options: { batchLimit?: number; organizationId?: string } = {},
): Promise<number> {
  const batchLimit = options.batchLimit ?? 500
  let automationsQuery = supabase
    .from('automations')
    .select('id, organization_id, trigger_config')
    .eq('trigger_type', 'deal_idle')
    .eq('is_active', true)
  if (options.organizationId) automationsQuery = automationsQuery.eq('organization_id', options.organizationId)
  const { data: automations, error } = await automationsQuery
  if (error) throw new Error('Não foi possível carregar automações deal_idle.')

  let enqueued = 0
  for (const automation of (automations ?? []) as Pick<AutomationRow, 'id' | 'organization_id' | 'trigger_config'>[]) {
    if (enqueued >= batchLimit) break
    const config = (automation.trigger_config as { idle_days?: number; deal_idle_cursor?: string | null } | null) ?? {}
    const idleDays = Number(config.idle_days ?? 0)
    if (!idleDays) continue

    const cutoff = new Date(Date.now() - idleDays * 86_400_000).toISOString()
    const pageLimit = batchLimit - enqueued

    // Cursor persistido em automations.trigger_config.deal_idle_cursor (jsonb
    // já existente, sem migration nova): id do último deal já examinado por
    // esta automação, ou null pra recomeçar do início. Substitui por completo
    // a leitura de histórico de automation_jobs dos rounds anteriores — que,
    // não importa se sem limite (round 1) ou com um cap fixo (round 2),
    // sempre acabava batendo num teto permanente, porque automation_jobs
    // nunca tem linha deletada (só status é atualizado) e o histórico total
    // só cresce ao longo da vida da automação. Com cursor, cada chamada faz
    // no máximo 1 query de deals (bounded pelo tamanho da página, nunca pelo
    // histórico) + 1 query de jobs existentes ESCOPADA a essa página pequena
    // (no máximo `pageLimit` ids) — nenhuma query cresce com o histórico.
    let dealsQuery = supabase
      .from('deals')
      .select('id, stage_entered_at')
      .eq('organization_id', automation.organization_id)
      .lt('stage_entered_at', cutoff)
      .order('id', { ascending: true })
      .limit(pageLimit)
    if (config.deal_idle_cursor) {
      dealsQuery = dealsQuery.gt('id', config.deal_idle_cursor)
    }
    const { data: dealsResult, error: dealsError } = await dealsQuery
    if (dealsError) {
      console.error(`[enqueueDealIdleJobs] falha ao buscar página de deals da automação ${automation.id}, pulando este ciclo:`, dealsError)
      continue
    }
    const deals = dealsResult ?? []

    // Chegou ao fim da tabela (pra este cursor/critério): a página veio com
    // menos itens do que o pedido. Reseta o cursor pra o próximo ciclo
    // recomeçar do início — cobre deals que ficaram elegíveis "por baixo" do
    // cursor antigo (ex.: reentraram em estágio depois que o cursor já tinha
    // avançado além do id deles). Se a página veio cheia, apenas avança o
    // cursor pro último id visto; ambíguo se há mais ou não, mas seguro: na
    // pior hipótese a próxima chamada faz uma página a mais sem retorno útil
    // e então reseta sozinha.
    //
    // Persistência adiada pro fim do processamento desta página (depois do
    // dedup e do insert, não aqui): se qualquer passo seguinte falhar, o
    // cursor NÃO avança e a próxima chamada reexamina a mesma página — retry
    // seguro, em vez de arriscar pular uma página que não foi de fato
    // processada com sucesso.
    const reachedEnd = deals.length < pageLimit
    const newCursor = reachedEnd ? null : (deals[deals.length - 1]?.id ?? config.deal_idle_cursor ?? null)
    const persistCursor = async () => {
      if (newCursor === (config.deal_idle_cursor ?? null)) return
      const { error: cursorError } = await supabase
        .from('automations')
        .update({ trigger_config: { ...config, deal_idle_cursor: newCursor } })
        .eq('id', automation.id)
      if (cursorError) {
        console.error(`[enqueueDealIdleJobs] falha ao gravar cursor da automação ${automation.id} (não fatal, próxima chamada reexamina esta página):`, cursorError)
      }
    }

    if (deals.length === 0) {
      await persistCursor()
      continue
    }

    // Dedup por chave composta (record_id + stage_entered_at), restrito a
    // esta página pequena (no máximo pageLimit ids) — barato porque nunca
    // olha o histórico inteiro, e preciso porque usa a chave composta
    // completa (ao contrário do record_id sozinho dos rounds 1-2): um deal
    // que reentrou em estágio com um novo stage_entered_at volta a ser
    // candidato a um novo job, como o dedup original sempre pretendeu.
    const { data: existingJobs, error: existingJobsError } = await supabase
      .from('automation_jobs')
      .select('record_id, trigger_payload')
      .eq('automation_id', automation.id)
      .in('record_id', deals.map((d) => d.id))
    if (existingJobsError) {
      console.error(`[enqueueDealIdleJobs] falha ao checar dedup da página da automação ${automation.id}, pulando este ciclo:`, existingJobsError)
      continue
    }
    const existingKeys = new Set(
      (existingJobs ?? []).map((j) => `${j.record_id}:${(j.trigger_payload as { stage_entered_at?: string } | null)?.stage_entered_at}`)
    )
    const toInsert = deals
      .filter((deal) => !existingKeys.has(`${deal.id}:${deal.stage_entered_at}`))
      .map((deal) => ({
        organization_id: automation.organization_id,
        automation_id: automation.id,
        record_type: 'deal' as const,
        record_id: deal.id,
        trigger_payload: { stage_entered_at: deal.stage_entered_at },
        root_event_id: crypto.randomUUID(),
      }))
    if (toInsert.length === 0) {
      await persistCursor()
      continue
    }

    const { data: inserted, error: insertError } = await supabase.from('automation_jobs').insert(toInsert).select('id')
    if (insertError) {
      console.error(`[enqueueDealIdleJobs] falha ao inserir jobs da automação ${automation.id}; cursor não avança, próxima chamada reexamina esta página:`, insertError)
      continue
    }
    enqueued += inserted?.length ?? toInsert.length
    await persistCursor()
  }
  return enqueued
}

export async function enqueueTaskDueNotifications(
  supabase: SupabaseClient<Database>,
  // Mesma razão do escopo opcional de `enqueueDealIdleJobs`: global por padrão, escopável no teste.
  options: { organizationId?: string } = {},
): Promise<number> {
  // `getLocalDateISO()` e não `new Date().toISOString()`: `toISOString` devolve UTC
  // independente do `TZ=America/Sao_Paulo` fixado em next.config.ts, então das 21h à
  // meia-noite o cron procurava tarefas que vencem AMANHÃ e ignorava as de hoje —
  // enquanto `due_date` é gravado pela UI em data local. 5ª recorrência desta classe
  // de bug no projeto (ver Fase 4, que fixou o TZ justamente por isso).
  const today = getLocalDateISO()
  let tasksQuery = supabase
    .from('tasks')
    .select('id, organization_id, title, owner_id, updated_at')
    .eq('due_date', today)
    .eq('status', 'pending')
    .not('owner_id', 'is', null)
  if (options.organizationId) tasksQuery = tasksQuery.eq('organization_id', options.organizationId)
  const { data: tasks, error } = await tasksQuery
  if (error) throw new Error('Não foi possível carregar tarefas vencendo hoje.')

  let created = 0
  for (const task of tasks ?? []) {
    const { data: existing } = await supabase
      .from('notifications')
      .select('id')
      .eq('link_record_id', task.id)
      .eq('type', 'task_due')
      .gte('created_at', task.updated_at)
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

const TAG_JOIN_BY_RECORD_TYPE: Record<AutomationRecordType, { table: 'lead_tags' | 'contact_tags' | 'company_tags' | 'deal_tags'; column: string }> = {
  lead: { table: 'lead_tags', column: 'lead_id' },
  contact: { table: 'contact_tags', column: 'contact_id' },
  company: { table: 'company_tags', column: 'company_id' },
  deal: { table: 'deal_tags', column: 'deal_id' },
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

  const tagJoin = TAG_JOIN_BY_RECORD_TYPE[recordType]
  const { data: tagRows } = await supabase
    .from(tagJoin.table)
    .select('tags(name)')
    .eq(tagJoin.column as never, recordId)

  const merged: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    merged[`record.${key}`] = value
  }
  for (const cv of customValues ?? []) {
    merged[`custom:${cv.definition_id}`] = cv.value
  }
  merged['record.tags'] = (tagRows ?? [])
    .map((r) => (r as unknown as { tags: { name: string } | null }).tags?.name)
    .filter((name): name is string => Boolean(name))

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
  supabase: SupabaseClient<Database>,
  // `organizationId` opcional: ver comentário em `enqueueDealIdleJobs`. Sem ele o tick é global,
  // que é como o cron de produção roda.
  options: { batchSize?: number; organizationId?: string } = {},
): Promise<{ processed: number }> {
  const batchSize = options.batchSize ?? 15
  const scope = options.organizationId ? { organizationId: options.organizationId } : {}

  try {
    await enqueueDealIdleJobs(supabase, scope)
  } catch (err) {
    console.error('Falha ao enfileirar jobs de negócio parado:', err)
  }
  try {
    await enqueueTaskDueNotifications(supabase, scope)
  } catch (err) {
    console.error('Falha ao enfileirar notificações de tarefa vencendo:', err)
  }

  const { data: jobs, error: claimError } = await supabase.rpc('automation_claim_jobs', {
    p_limit: batchSize,
    p_organization_id: options.organizationId ?? undefined,
  })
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

// ---------------------------------------------------------------------------
// Tick das inscrições (Task 11)
// ---------------------------------------------------------------------------

const LOTE_PADRAO_DE_INSCRICOES = 100

export type ProcessDueEnrollmentsResult = {
  processed: number
  completed: number
  waiting: number
  failed: number
}

/**
 * Pega um lote de inscrições vencidas e avança cada uma.
 *
 * A rota roda como função na Vercel, com teto de duração: o tick processa UM
 * lote e devolve. Como roda a cada minuto, a fila drena sozinha. Tentar
 * esvaziar tudo é o que estoura o tempo e deixa inscrição em estado indefinido.
 *
 * A seleção é um claim atômico com lease (`automation_claim_enrollments`), não
 * um `select`: duas invocações sobrepostas do `pg_cron` pegariam a mesma
 * inscrição e rodariam os mesmos passos duas vezes — e as ações são inserts
 * puros, sem dedupe (tarefa, negócio e alerta duplicados na tela do cliente).
 * O lease é devolvido ao fim de cada avanço; a expiração no banco é só a rede
 * de segurança para um processo que morra no meio.
 *
 * `organizationId` opcional segue o padrão de `enqueueDealIdleJobs`: sem ele o
 * tick é global, que é como o cron de produção roda.
 */
export async function processDueEnrollments(
  supabase: SupabaseClient<Database>,
  options: { now: string; batchLimit?: number; organizationId?: string },
): Promise<ProcessDueEnrollmentsResult> {
  const limite = options.batchLimit ?? LOTE_PADRAO_DE_INSCRICOES

  const { data, error } = await supabase.rpc('automation_claim_enrollments', {
    p_limit: limite,
    p_now: options.now,
    p_organization_id: options.organizationId ?? undefined,
  })
  if (error) throw new Error(`Não foi possível reivindicar inscrições vencidas: ${error.message}`)

  const contagem: ProcessDueEnrollmentsResult = { processed: 0, completed: 0, waiting: 0, failed: 0 }
  for (const inscricao of data ?? []) {
    try {
      const r = await advanceEnrollmentWithClient(supabase, inscricao.id, { now: options.now })
      if (r.status === 'completed') contagem.completed++
      else if (r.status === 'waiting') contagem.waiting++
      else if (r.status === 'failed') contagem.failed++
    } catch (err) {
      // Uma inscrição que explode não pode derrubar o lote inteiro: as outras
      // do lote já não seriam processadas e ficariam presas até o lease vencer.
      // Conta como falha da rodada; a inscrição em si continua no estado que
      // estava e volta no próximo tick.
      contagem.failed++
      console.error(`[processDueEnrollments] falha inesperada ao avançar a inscrição ${inscricao.id}:`, err)
    } finally {
      // Devolve o lease SEMPRE — inclusive quando o avanço explodiu. Sem isto,
      // a inscrição só voltaria a andar quando o lease expirasse.
      const { error: erroDeLiberacao } = await supabase
        .from('automation_enrollments')
        .update({ claimed_at: null })
        .eq('id', inscricao.id)
        .eq('organization_id', inscricao.organization_id)
      if (erroDeLiberacao) {
        console.error(`[processDueEnrollments] falha ao devolver o lease da inscrição ${inscricao.id} (ela volta quando o lease expirar):`, erroDeLiberacao)
      }
    }
    contagem.processed++
  }

  return contagem
}
