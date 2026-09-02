import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { enqueueDealIdleJobs, enqueueTaskDueNotifications } from '@/server/automation-engine'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

const MINIMAL_GRAPH = { nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }

describe('enqueueDealIdleJobs', () => {
  it('enfileira 1 job para negócio parado há mais que o limite, e não duplica numa segunda chamada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`idle-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`idle-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Idle A', org_slug: `idle-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Parado', trigger_type: 'deal_idle', trigger_config: { idle_days: 7 }, graph: MINIMAL_GRAPH,
    }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()
    const staleDate = new Date(Date.now() - 10 * 86_400_000).toISOString()
    await admin.from('deals').update({ stage_entered_at: staleDate }).eq('id', deal!.id)

    const firstRun = await enqueueDealIdleJobs(admin as never)
    expect(firstRun).toBeGreaterThanOrEqual(1)
    const { data: jobsAfterFirst } = await admin.from('automation_jobs').select('id').eq('automation_id', automation!.id).eq('record_id', deal!.id)
    expect(jobsAfterFirst).toHaveLength(1)

    await enqueueDealIdleJobs(admin as never)
    const { data: jobsAfterSecond } = await admin.from('automation_jobs').select('id').eq('automation_id', automation!.id).eq('record_id', deal!.id)
    expect(jobsAfterSecond).toHaveLength(1) // não duplicou
  })

  it('não enfileira para negócio dentro do limite nem para automação inativa', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`idle-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`idle-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Idle B', org_slug: `idle-b-${suffix}` })
    const orgId = (org as { id: string }).id
    await client.from('automations').insert({
      organization_id: orgId, name: 'Inativa', trigger_type: 'deal_idle', trigger_config: { idle_days: 1 }, graph: MINIMAL_GRAPH, is_active: false,
    })
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    // recém-criado: stage_entered_at = agora, dentro de qualquer limite razoável.
    await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    })

    await enqueueDealIdleJobs(admin as never)
    const { data: jobs } = await admin.from('automation_jobs').select('id').eq('organization_id', orgId)
    expect(jobs).toEqual([])
  })

  it('respeita o limite de lote por execução, processando o restante na chamada seguinte', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`idle-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`idle-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Idle C', org_slug: `idle-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Parado C', trigger_type: 'deal_idle', trigger_config: { idle_days: 7 }, graph: MINIMAL_GRAPH,
    }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const staleDate = new Date(Date.now() - 10 * 86_400_000).toISOString()
    const dealIds: string[] = []
    for (let i = 0; i < 3; i++) {
      const { data: deal } = await client.from('deals').insert({
        organization_id: orgId, title: `D${i}`, pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
      }).select().single()
      await admin.from('deals').update({ stage_entered_at: staleDate }).eq('id', deal!.id)
      dealIds.push(deal!.id)
    }

    const firstRun = await enqueueDealIdleJobs(admin as never, { batchLimit: 2 })
    expect(firstRun).toBe(2)
    const { data: jobsAfterFirst } = await admin.from('automation_jobs').select('record_id').eq('automation_id', automation!.id)
    expect(jobsAfterFirst).toHaveLength(2)

    const secondRun = await enqueueDealIdleJobs(admin as never, { batchLimit: 2 })
    expect(secondRun).toBe(1) // o negócio restante
    const { data: jobsAfterSecond } = await admin.from('automation_jobs').select('record_id').eq('automation_id', automation!.id)
    expect(jobsAfterSecond).toHaveLength(3)
    expect(new Set(jobsAfterSecond!.map((j) => j.record_id))).toEqual(new Set(dealIds))
  })

  it('cursor avança entre chamadas mesmo quando a primeira página vem inteiramente já enfileirada, alcançando o negócio no fim da ordenação por id', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`idle-e-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`idle-e-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Idle E', org_slug: `idle-e-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Parado E', trigger_type: 'deal_idle', trigger_config: { idle_days: 7 }, graph: MINIMAL_GRAPH,
    }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const staleDate = new Date(Date.now() - 10 * 86_400_000).toISOString()

    const dealIds: string[] = []
    for (let i = 0; i < 4; i++) {
      const { data: deal } = await client.from('deals').insert({
        organization_id: orgId, title: `D${i}`, pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
      }).select().single()
      await admin.from('deals').update({ stage_entered_at: staleDate }).eq('id', deal!.id)
      dealIds.push(deal!.id)
    }
    // Descobre a ordem real que a função usa (order by id ascending) relendo
    // do banco — inclusive o stage_entered_at EXATAMENTE como o
    // Postgres/PostgREST o serializa (pode diferir em formatação da string
    // ISO original em JS, ex. "+00:00" vs "Z"), porque o dedup por chave
    // composta compara string a string contra o que a função lê da tabela
    // deals, não contra a string original que escrevemos no UPDATE.
    const { data: dealsFromDb } = await admin
      .from('deals').select('id, stage_entered_at').in('id', dealIds).order('id', { ascending: true })
    const [seeded1, seeded2, , last] = dealsFromDb!
    const lastInOrder = last.id
    // Simula estado "já enfileirado de execuções anteriores" pros 2 primeiros
    // nessa ordem — sem passar pela função, direto no banco — deixando os
    // outros 2 (incluindo o último na ordenação) como backlog novo.
    await admin.from('automation_jobs').insert([
      { organization_id: orgId, automation_id: automation!.id, record_type: 'deal', record_id: seeded1.id, trigger_payload: { stage_entered_at: seeded1.stage_entered_at }, root_event_id: crypto.randomUUID() },
      { organization_id: orgId, automation_id: automation!.id, record_type: 'deal', record_id: seeded2.id, trigger_payload: { stage_entered_at: seeded2.stage_entered_at }, root_event_id: crypto.randomUUID() },
    ])

    // batchLimit pequeno (2) faz a primeira página bater exatamente nos 2
    // negócios que já têm job (os primeiros na ordenação por id) — sem
    // cursor, a função ficaria presa reexaminando essa mesma página pra
    // sempre (o teto silencioso que este round corrige). Com cursor
    // persistido, mesmo uma página inteiramente deduplicada avança o cursor,
    // e chamadas seguintes alcançam o backlog novo, incluindo o negócio no
    // fim da ordenação por id.
    for (let i = 0; i < 4; i++) {
      await enqueueDealIdleJobs(admin as never, { batchLimit: 2 })
    }

    const { data: jobs } = await admin.from('automation_jobs').select('record_id').eq('automation_id', automation!.id)
    expect(jobs).toHaveLength(4) // os 2 pré-existentes + os 2 novos, sem duplicar
    expect(new Set(jobs!.map((j) => j.record_id))).toEqual(new Set(dealIds))
    expect(jobs!.some((j) => j.record_id === lastInOrder)).toBe(true) // alcançou o último da ordenação
  })
})

describe('enqueueTaskDueNotifications', () => {
  it('cria notificação para tarefa pendente vencendo hoje com responsável, sem duplicar numa segunda chamada', async () => {
    const suffix = Date.now()
    const owner = await createConfirmedUser(`due-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`due-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Due A', org_slug: `due-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const today = new Date().toISOString().slice(0, 10)
    const { data: task } = await client.from('tasks').insert({
      organization_id: orgId, title: 'Ligar', type: 'call', owner_id: owner.id, lead_id: lead!.id, due_date: today,
    }).select().single()

    const firstRun = await enqueueTaskDueNotifications(admin as never)
    expect(firstRun).toBeGreaterThanOrEqual(1)
    const { data: after } = await admin.from('notifications').select('id').eq('recipient_id', owner.id).eq('link_record_id', task!.id)
    expect(after).toHaveLength(1)

    await enqueueTaskDueNotifications(admin as never)
    const { data: afterSecond } = await admin.from('notifications').select('id').eq('recipient_id', owner.id).eq('link_record_id', task!.id)
    expect(afterSecond).toHaveLength(1) // não duplicou
  })

  it('não notifica tarefa concluída nem tarefa sem responsável', async () => {
    const suffix = Date.now()
    const owner = await createConfirmedUser(`due-b-owner-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`due-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`due-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Due B', org_slug: `due-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const today = new Date().toISOString().slice(0, 10)
    await client.from('tasks').insert({ organization_id: orgId, title: 'Sem responsável', type: 'call', lead_id: lead!.id, due_date: today })
    await client.from('tasks').insert({
      organization_id: orgId, title: 'Concluída', type: 'call', owner_id: owner.id, lead_id: lead!.id, due_date: today, status: 'completed',
    })

    await enqueueTaskDueNotifications(admin as never)
    const { data: notifications } = await admin.from('notifications').select('id').eq('organization_id', orgId)
    expect(notifications).toEqual([])
  })

  it('gera nova notificação depois que a tarefa é reagendada (mesmo task_id)', async () => {
    const suffix = Date.now()
    const owner = await createConfirmedUser(`due-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`due-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Due C', org_slug: `due-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const today = new Date().toISOString().slice(0, 10)
    const { data: task } = await client.from('tasks').insert({
      organization_id: orgId, title: 'Ligar', type: 'call', owner_id: owner.id, lead_id: lead!.id, due_date: today,
    }).select().single()

    await enqueueTaskDueNotifications(admin as never)
    const { data: firstNotifs } = await admin.from('notifications').select('id').eq('link_record_id', task!.id)
    expect(firstNotifs).toHaveLength(1)
    const firstNotificationId = firstNotifs![0]!.id

    // Reagenda a tarefa pra hoje de novo (due_date igual, mas updated_at avança) via RPC real —
    // simula "a tarefa venceu, foi adiada, e venceu de novo hoje".
    const { error: rescheduleErr } = await client.rpc('reschedule_task', { p_task_id: task!.id, p_due_date: today, p_due_time: null })
    expect(rescheduleErr).toBeNull()

    await enqueueTaskDueNotifications(admin as never)
    const { data: afterReschedule } = await admin.from('notifications').select('id').eq('link_record_id', task!.id)
    expect(afterReschedule!.length).toBe(2) // a original + a nova pós-reagendamento
    expect(afterReschedule!.some((n) => n.id === firstNotificationId)).toBe(true) // a original não foi apagada
  })
})
