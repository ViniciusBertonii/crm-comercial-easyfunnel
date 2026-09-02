import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { loadAutomationRecord, executeAction } from '@/server/automation-engine'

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

describe('loadAutomationRecord', () => {
  it('mescla colunas do lead com valores de campo personalizado', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`load-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`load-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Load A', org_slug: `load-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L', source: 'site' }).select().single()
    const { data: def } = await client.from('custom_field_definitions').insert({
      organization_id: orgId, entity_type: 'lead', name: 'Orçamento', field_type: 'number',
    }).select().single()
    await client.from('custom_field_values').insert({ organization_id: orgId, definition_id: def!.id, record_id: lead!.id, value: 9000 })

    const record = await loadAutomationRecord(admin as never, 'lead', lead!.id)
    expect(record!['record.name']).toBe('L')
    expect(record!['record.source']).toBe('site')
    expect(record![`custom:${def!.id}`]).toBe(9000)
  })

  it('devolve null quando o registro não existe', async () => {
    const record = await loadAutomationRecord(admin as never, 'lead', crypto.randomUUID())
    expect(record).toBeNull()
  })

  it('inclui as tags do registro em record.tags', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`load-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`load-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Load B', org_slug: `load-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: tagVip } = await client.from('tags').insert({ organization_id: orgId, name: 'VIP' }).select().single()
    const { data: tagQuente } = await client.from('tags').insert({ organization_id: orgId, name: 'Quente' }).select().single()
    await client.from('lead_tags').insert([{ lead_id: lead!.id, tag_id: tagVip!.id }, { lead_id: lead!.id, tag_id: tagQuente!.id }])

    const record = await loadAutomationRecord(admin as never, 'lead', lead!.id)
    expect(record!['record.tags']).toEqual(expect.arrayContaining(['VIP', 'Quente']))
    expect((record!['record.tags'] as string[])).toHaveLength(2)
  })

  it('record.tags vem vazio quando o registro não tem tags', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`load-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`load-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Load C', org_slug: `load-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'Sem tag' }).select().single()

    const record = await loadAutomationRecord(admin as never, 'lead', lead!.id)
    expect(record!['record.tags']).toEqual([])
  })
})

describe('executeAction', () => {
  it('create_task chama a RPC e devolve success', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`exec-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`exec-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Exec A', org_slug: `exec-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const result = await executeAction(admin as never, {
      organizationId: orgId, automationId: crypto.randomUUID(), recordType: 'lead', recordId: lead!.id,
      rootEventId: crypto.randomUUID(), depth: 0,
    }, { nodeId: 'a1', actionType: 'create_task', params: { title: 'Ligar', type: 'call', dueInDays: 1 } })
    expect(result.status).toBe('success')
    const { data: tasks } = await admin.from('tasks').select('id').eq('lead_id', lead!.id)
    expect(tasks).toHaveLength(1)
  })

  it('move_stage com recordType diferente de deal devolve error sem chamar a RPC', async () => {
    const result = await executeAction(admin as never, {
      organizationId: crypto.randomUUID(), automationId: crypto.randomUUID(), recordType: 'lead', recordId: crypto.randomUUID(),
      rootEventId: crypto.randomUUID(), depth: 0,
    }, { nodeId: 'a1', actionType: 'move_stage', params: { stageId: crypto.randomUUID() } })
    expect(result.status).toBe('error')
  })

  it('falha da RPC (ex.: tag inexistente) devolve status error com a mensagem, sem lançar', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`exec-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`exec-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Exec B', org_slug: `exec-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const result = await executeAction(admin as never, {
      organizationId: orgId, automationId: crypto.randomUUID(), recordType: 'lead', recordId: lead!.id,
      rootEventId: crypto.randomUUID(), depth: 0,
    }, { nodeId: 'a1', actionType: 'add_tag', params: { tagId: crypto.randomUUID() } })
    expect(result.status).toBe('error')
    if (result.status === 'error') expect(result.message).toMatch(/[Tt]ag/)
  })
})
