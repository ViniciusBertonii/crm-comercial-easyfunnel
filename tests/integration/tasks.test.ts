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

describe('isolamento e ownership de tasks entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let contactAId: string
  let dealAId: string
  let taskAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`task-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`task-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`task-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`task-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Task A Org', org_slug: `task-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientB.rpc('create_organization', {
      org_name: 'Task B Org', org_slug: `task-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Task A' }).select().single()
    contactAId = contact!.id

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    const { data: stage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio Task A', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contactAId })
      .select()
      .single()
    dealAId = deal!.id

    const { data: task, error: errTask } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Ligar para o contato', type: 'call', contact_id: contactAId, deal_id: dealAId })
      .select()
      .single()
    if (errTask) throw errTask
    taskAId = task.id
  })

  it('usuário A vê a tarefa que criou', async () => {
    const { data } = await clientA.from('tasks').select('*').eq('id', taskAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê a tarefa da organização A', async () => {
    const { data } = await clientB.from('tasks').select('*').eq('id', taskAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar a tarefa da organização A', async () => {
    const { data } = await clientB.from('tasks').update({ title: 'Hackeado' }).eq('id', taskAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue excluir a tarefa da organização A', async () => {
    await clientB.from('tasks').delete().eq('id', taskAId)
    const { data } = await clientA.from('tasks').select('*').eq('id', taskAId)
    expect(data).toHaveLength(1)
  })

  it('aceita uma tarefa solta, sem nenhum vínculo', async () => {
    const { error } = await clientA.from('tasks').insert({ organization_id: orgAId, title: 'Tarefa solta', type: 'general' })
    expect(error).toBeNull()
  })

  it('rejeita contact_id de outra organização', async () => {
    const { data: contactB } = await clientB.from('contacts').insert({ organization_id: orgBId, name: 'Contato B' }).select().single()
    const { error } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Tarefa cross-org', type: 'general', contact_id: contactB!.id })
    expect(error).not.toBeNull()
  })

  it('rejeita deal_id de outra organização', async () => {
    const { data: pipelineB } = await clientB.from('pipelines').insert({ organization_id: orgBId, name: 'Pipeline B' }).select().single()
    const { data: stageB } = await clientB
      .from('pipeline_stages').insert({ pipeline_id: pipelineB!.id, name: 'Etapa B', position: 0 }).select().single()
    const { data: contactB } = await clientB.from('contacts').insert({ organization_id: orgBId, name: 'Contato B2' }).select().single()
    const { data: dealB } = await clientB
      .from('deals')
      .insert({ organization_id: orgBId, title: 'Negócio B', pipeline_id: pipelineB!.id, stage_id: stageB!.id, contact_id: contactB!.id })
      .select()
      .single()

    const { error } = await clientA
      .from('tasks')
      .insert({ organization_id: orgAId, title: 'Tarefa cross-org deal', type: 'general', deal_id: dealB!.id })
    expect(error).not.toBeNull()
  })
})
