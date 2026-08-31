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

describe('timeline: task_created e activity_logged em múltiplas entidades vinculadas', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let contactId: string
  let dealId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tat-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`tat-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'TAT Org', org_slug: `tat-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato TAT' }).select().single()
    contactId = contact!.id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: deal } = await client
      .from('deals')
      .insert({ organization_id: orgId, title: 'Negócio TAT', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contactId })
      .select()
      .single()
    dealId = deal!.id
  })

  it('criar uma tarefa vinculada a contato e negócio grava task_created para os dois', async () => {
    const { data: task } = await client
      .from('tasks')
      .insert({ organization_id: orgId, title: 'Ligar e negociar', type: 'call', contact_id: contactId, deal_id: dealId })
      .select()
      .single()

    const { data: contactLog } = await client
      .from('activity_log').select('*').eq('record_id', contactId).eq('event_type', 'task_created')
    expect(contactLog).toHaveLength(1)
    expect(contactLog![0].payload.task_id).toBe(task!.id)

    const { data: dealLog } = await client
      .from('activity_log').select('*').eq('record_id', dealId).eq('event_type', 'task_created')
    expect(dealLog).toHaveLength(1)
  })

  it('criar uma tarefa solta não grava nenhum task_created', async () => {
    const before = await client.from('activity_log').select('id').eq('event_type', 'task_created')
    await client.from('tasks').insert({ organization_id: orgId, title: 'Tarefa solta', type: 'general' })
    const after = await client.from('activity_log').select('id').eq('event_type', 'task_created')
    expect(after.data!.length).toBe(before.data!.length)
  })

  it('criar uma atividade vinculada a contato grava activity_logged', async () => {
    const { data: activity } = await client
      .from('activities')
      .insert({ organization_id: orgId, type: 'call', occurred_at: new Date().toISOString(), contact_id: contactId, result: 'Atendeu' })
      .select()
      .single()

    const { data: contactLog } = await client
      .from('activity_log').select('*').eq('record_id', contactId).eq('event_type', 'activity_logged')
    expect(contactLog).toHaveLength(1)
    expect(contactLog![0].payload.activity_id).toBe(activity!.id)
  })

  it('atualizar uma tarefa existente não grava um novo task_created (só no insert)', async () => {
    const { data: task } = await client
      .from('tasks').insert({ organization_id: orgId, title: 'Original', type: 'general', contact_id: contactId }).select().single()
    const before = await client.from('activity_log').select('id').eq('record_id', contactId).eq('event_type', 'task_created')
    await client.from('tasks').update({ title: 'Editada' }).eq('id', task!.id)
    const after = await client.from('activity_log').select('id').eq('record_id', contactId).eq('event_type', 'task_created')
    expect(after.data!.length).toBe(before.data!.length)
  })
})
