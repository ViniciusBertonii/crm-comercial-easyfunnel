import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { processAutomationJob } from '@/server/automation-engine'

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

async function insertJob(orgId: string, automationId: string, recordId: string, overrides: Record<string, unknown> = {}) {
  const { data } = await admin.from('automation_jobs').insert({
    organization_id: orgId, automation_id: automationId, record_type: 'lead', record_id: recordId,
    root_event_id: crypto.randomUUID(), ...overrides,
  }).select().single()
  return data!
}

describe('processAutomationJob', () => {
  it('percorre o grafo e executa a ação, gravando automation_runs e o contador da automação', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ A', org_slug: `pj-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: { title: 'Ligar', type: 'call', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A1', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id)
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('success')

    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toHaveLength(1)

    const { data: runs } = await admin.from('automation_runs').select('*').eq('job_id', job.id)
    expect(runs).toHaveLength(1)
    expect(runs![0].status).toBe('success')
    expect(runs![0].path).toHaveLength(1)

    const { data: automationAfter } = await admin.from('automations').select('run_count, last_run_at').eq('id', automation!.id).single()
    expect(automationAfter!.run_count).toBe(1)
    expect(automationAfter!.last_run_at).not.toBeNull()
  })

  it('job com depth acima do limite não executa e é marcado blocked_depth', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ B', org_slug: `pj-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: { title: 'X', type: 'call', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A2', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id, { depth: 6 })
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('blocked_depth')
    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toEqual([])
  })

  it('segunda execução do mesmo (automation_id, record_id, root_event_id) é skipped_duplicate', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ C', org_slug: `pj-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: { title: 'X', type: 'call', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A3', trigger_type: 'lead_created', graph,
    }).select().single()

    const rootEventId = crypto.randomUUID()
    const job1 = await insertJob(orgId, automation!.id, lead!.id, { root_event_id: rootEventId })
    await processAutomationJob(admin as never, job1)
    const job2 = await insertJob(orgId, automation!.id, lead!.id, { root_event_id: rootEventId })
    const result2 = await processAutomationJob(admin as never, job2)
    expect(result2.status).toBe('skipped_duplicate')

    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toHaveLength(1) // só a primeira execução criou tarefa
  })

  it('ação que falha registra status error no path e na automação, sem lançar', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-d-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-d-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ D', org_slug: `pj-d-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'add_tag', params: { tagId: crypto.randomUUID() } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A4', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id)
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('error')
    const { data: automationAfter } = await admin.from('automations').select('last_error').eq('id', automation!.id).single()
    expect(automationAfter!.last_error).not.toBeNull()
  })

  it('ação que falha pula os nós que dependem dela, mas não ramos irmãos independentes do gatilho', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-e-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-e-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ E', org_slug: `pj-e-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    // a1 falha (tag inexistente na org) -> a2 (filho de a1) deve ser pulado. a3 (ramo
    // independente, direto do gatilho) deve rodar normalmente.
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'add_tag', params: { tagId: crypto.randomUUID() } } },
        { id: 'a2', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: { title: 'Não deveria criar', type: 'call', dueInDays: 1 } } },
        { id: 'a3', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'log_activity', params: { activityType: 'note' } } },
      ],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 'a1', target: 'a2' },
        { id: 'e3', source: 't', target: 'a3' },
      ],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A5', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id)
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('error')

    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toEqual([]) // a2 nunca rodou

    const { data: run } = await admin.from('automation_runs').select('path').eq('job_id', job.id).single()
    const path = run!.path as { node_id: string; result: string }[]
    expect(path.find((p) => p.node_id === 'a1')!.result).toBe('error')
    expect(path.find((p) => p.node_id === 'a2')!.result).toBe('skipped')
    expect(path.find((p) => p.node_id === 'a3')!.result).toBe('success')
  })

  it('condição com record.tags "contains" segue o ramo certo conforme as tags do registro', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pj-f-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`pj-f-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'PJ F', org_slug: `pj-f-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: tag } = await client.from('tags').insert({ organization_id: orgId, name: 'vip' }).select().single()
    await client.from('lead_tags').insert({ lead_id: lead!.id, tag_id: tag!.id })
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'c1', type: 'condition', position: { x: 0, y: 0 }, data: { field: 'record.tags', operator: 'contains', value: 'vip' } },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'log_activity', params: { activityType: 'note' } } },
        { id: 'a2', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'log_activity', params: { activityType: 'call' } } },
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'A6', trigger_type: 'lead_created', graph,
    }).select().single()

    const job = await insertJob(orgId, automation!.id, lead!.id)
    const result = await processAutomationJob(admin as never, job)
    expect(result.status).toBe('success')
    const { data: run } = await admin.from('automation_runs').select('path').eq('job_id', job.id).single()
    const path = run!.path as { node_id: string }[]
    expect(path.map((p) => p.node_id)).toEqual(['a1']) // ramo "Sim": o lead tem a tag "vip"
  })
})
