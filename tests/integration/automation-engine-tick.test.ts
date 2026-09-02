import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { processAutomationTickWithClient } from '@/server/automation-engine'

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

describe('processAutomationTickWithClient', () => {
  // Vários round-trips sequenciais contra o Supabase na nuvem (sem Docker local) —
  // o timeout padrão de 5s do Vitest é curto demais para essa latência de rede.
  it('processa um job pendente de ponta a ponta e marca done', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`tick-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tick-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tick A', org_slug: `tick-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_alert', params: { recipientId: user.id, title: 'Oi' } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Tick', trigger_type: 'lead_created', graph, created_by: user.id,
    }).select().single()
    const { data: job } = await admin.from('automation_jobs').insert({
      organization_id: orgId, automation_id: automation!.id, record_type: 'lead', record_id: lead!.id,
      root_event_id: crypto.randomUUID(),
      // run_after calculado pelo relógio LOCAL do processo de teste (em vez de confiar no
      // default now() do SERVIDOR) — torna o teste resiliente a qualquer skew de relógio de
      // até 5 minutos entre este ambiente e o Supabase na nuvem.
      run_after: new Date(Date.now() - 5 * 60_000).toISOString(),
    }).select().single()

    const result = await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    expect(result.processed).toBeGreaterThanOrEqual(1)

    const { data: jobAfter } = await admin.from('automation_jobs').select('status').eq('id', job!.id).single()
    expect(jobAfter!.status).toBe('done')
    const { data: notifications } = await admin.from('notifications').select('id').eq('recipient_id', user.id).eq('type', 'automation_alert')
    expect(notifications!.length).toBeGreaterThanOrEqual(1)
  }, 30000)

  it('erro não tratado (grafo malformado) faz backoff 2x e falha na 3ª tentativa, alertando quem criou', async () => {
    const suffix = Date.now()
    const creator = await createConfirmedUser(`tick-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tick-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tick B', org_slug: `tick-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    // grafo sem "edges" — walkGraph lança TypeError ao tentar `.filter` em undefined, simulando um
    // erro não tratado fora do controle de executeAction.
    const { data: automation } = await admin.from('automations').insert({
      organization_id: orgId, name: 'Quebrada', trigger_type: 'lead_created',
      graph: { nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }] }, created_by: creator.id,
    }).select().single()
    const { data: job } = await admin.from('automation_jobs').insert({
      organization_id: orgId, automation_id: automation!.id, record_type: 'lead', record_id: lead!.id,
      root_event_id: crypto.randomUUID(),
      // run_after calculado pelo relógio LOCAL do processo de teste (em vez de confiar no
      // default now() do SERVIDOR) — torna a 1ª chamada resiliente a qualquer skew de relógio
      // de até 5 minutos entre este ambiente e o Supabase na nuvem.
      run_after: new Date(Date.now() - 5 * 60_000).toISOString(),
    }).select().single()

    await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    let { data: jobAfter } = await admin.from('automation_jobs').select('status, attempts, run_after').eq('id', job!.id).single()
    expect(jobAfter!.status).toBe('pending')
    expect(jobAfter!.attempts).toBe(1)

    // acelera o backoff pra não esperar 2 minutos reais entre tentativas.
    await admin.from('automation_jobs').update({ run_after: new Date().toISOString() }).eq('id', job!.id)
    await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    ;({ data: jobAfter } = await admin.from('automation_jobs').select('status, attempts, run_after').eq('id', job!.id).single())
    expect(jobAfter!.status).toBe('pending')
    expect(jobAfter!.attempts).toBe(2)

    await admin.from('automation_jobs').update({ run_after: new Date().toISOString() }).eq('id', job!.id)
    await processAutomationTickWithClient(admin as never, { batchSize: 10 })
    ;({ data: jobAfter } = await admin.from('automation_jobs').select('status, attempts').eq('id', job!.id).single())
    expect(jobAfter!.status).toBe('failed')
    expect(jobAfter!.attempts).toBe(3)

    const { data: alert } = await admin.from('notifications').select('*').eq('recipient_id', creator.id).eq('type', 'automation_failed')
    expect(alert!.length).toBeGreaterThanOrEqual(1)
  }, 60000)

  it('duas chamadas concorrentes ao tick não processam o mesmo job duas vezes', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`tick-race-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tick-race-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tick Race', org_slug: `tick-race-${suffix}` })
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
      organization_id: orgId, name: 'Race', trigger_type: 'lead_created', graph, created_by: user.id,
    }).select().single()
    const { data: job } = await admin.from('automation_jobs').insert({
      organization_id: orgId, automation_id: automation!.id, record_type: 'lead', record_id: lead!.id,
      root_event_id: crypto.randomUUID(), run_after: new Date(Date.now() - 5 * 60_000).toISOString(),
    }).select().single()

    const [resultA, resultB] = await Promise.all([
      processAutomationTickWithClient(admin as never, { batchSize: 10 }),
      processAutomationTickWithClient(admin as never, { batchSize: 10 }),
    ])
    expect(resultA.processed + resultB.processed).toBe(1) // só uma das duas chamadas pegou o job

    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toHaveLength(1) // não duplicou a tarefa
  }, 30000)

  it('erro ao enfileirar negócios parados não impede o processamento de jobs pendentes no mesmo tick', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`tick-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tick-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tick C', org_slug: `tick-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_alert', params: { recipientId: user.id, title: 'Oi' } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Tick C', trigger_type: 'lead_created', graph, created_by: user.id,
    }).select().single()
    const { data: job } = await admin.from('automation_jobs').insert({
      organization_id: orgId, automation_id: automation!.id, record_type: 'lead', record_id: lead!.id,
      root_event_id: crypto.randomUUID(),
      run_after: new Date(Date.now() - 5 * 60_000).toISOString(),
    }).select().single()

    // Proxy que faz a query de automações deal_idle (usada só por enqueueDealIdleJobs) falhar,
    // delegando todo o resto — inclusive claim/processamento de jobs — pro client admin real.
    // Prova que um erro de enqueue não aborta o resto do tick (I3), sem precisar simular uma
    // falha de rede/permissão real contra o Supabase.
    let dealIdleQueryCount = 0
    const flakyClient = new Proxy(admin, {
      get(target, prop, receiver) {
        if (prop === 'from') {
          return (table: string) => {
            if (table === 'automations') {
              dealIdleQueryCount++
              // Quebra apenas a primeira query de automações (enqueueDealIdleJobs).
              // Queries subsequentes (processAutomationJob) passam normalmente.
              if (dealIdleQueryCount === 1) {
                return { select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: null, error: { message: 'falha simulada' } }) }) }) }
              }
            }
            return target.from(table)
          }
        }
        const value = Reflect.get(target, prop, receiver)
        if (typeof value === 'function') {
          return value.bind(target)
        }
        return value
      },
    })

    const result = await processAutomationTickWithClient(flakyClient as never, { batchSize: 10 })
    expect(result.processed).toBeGreaterThanOrEqual(1)

    const { data: jobAfter } = await admin.from('automation_jobs').select('status').eq('id', job!.id).single()
    expect(jobAfter!.status).toBe('done')
  }, 30000)
})
