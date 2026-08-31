import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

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

describe('complete_task', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let contactAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`ct-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`ct-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`ct-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`ct-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'CT A Org', org_slug: `ct-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'CT B Org', org_slug: `ct-b-org-${suffix}` })

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato CT' }).select().single()
    contactAId = contact!.id
  })

  it('conclui sem registrar atividade quando resultado/observações não são informados', async () => {
    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Sem resultado', type: 'call', contact_id: contactAId, due_date: '2026-09-15', due_time: '09:00' })
      .select()
      .single()

    const { data, error } = await clientA.rpc('complete_task', { p_task_id: task!.id })
    expect(error).toBeNull()
    expect(data.status).toBe('completed')
    expect(data.completed_at).not.toBeNull()

    const { data: event } = await clientA.from('calendar_events').select('*').eq('task_id', task!.id)
    expect(event).toEqual([])

    const { data: activities } = await clientA.from('activities').select('*').eq('source_task_id', task!.id)
    expect(activities).toEqual([])
  })

  it('conclui com resultado e observações gera uma activity vinculada', async () => {
    // Contato isolado (não o `contactAId` do beforeAll): a RPC grava um evento
    // task_completed em activity_log a cada conclusão, incondicionalmente ao
    // registro de activity — reusar contactAId (já usado no teste anterior)
    // deixaria 2 eventos para o mesmo record_id, quebrando a asserção de
    // toHaveLength(1) abaixo por contaminação entre testes, não por bug da RPC.
    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato CT 2' }).select().single()
    const contact2Id = contact!.id

    const { data: task } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Ligação de qualificação', type: 'call', contact_id: contact2Id })
      .select()
      .single()

    const { data, error } = await clientA.rpc('complete_task', {
      p_task_id: task!.id, p_activity_result: 'Atendeu e agendou reunião', p_activity_observations: 'Ligar de novo semana que vem',
    })
    expect(error).toBeNull()
    expect(data.status).toBe('completed')

    const { data: activities } = await clientA.from('activities').select('*').eq('source_task_id', task!.id)
    expect(activities).toHaveLength(1)
    expect(activities![0].type).toBe('call')
    expect(activities![0].result).toBe('Atendeu e agendou reunião')
    expect(activities![0].contact_id).toBe(contact2Id)

    const { data: log } = await clientA.from('activity_log').select('*').eq('record_id', contact2Id).eq('event_type', 'task_completed')
    expect(log).toHaveLength(1)
  })

  it('usuário B não consegue concluir uma tarefa da organização A', async () => {
    const { data: task } = await clientA
      .from('tasks').insert({ organization_id: orgAId, title: 'Tarefa A', type: 'general' }).select().single()
    const { error } = await clientB.rpc('complete_task', { p_task_id: task!.id })
    expect(error).not.toBeNull()
  })
})
