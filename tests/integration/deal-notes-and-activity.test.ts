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

describe('deals: activity_log automático, notas e custom fields', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let pipelineAId: string
  let openStageId: string
  let secondOpenStageId: string
  let dealAId: string
  let ownerId: string
  let tagAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const userA = await createConfirmedUser(`dna-a-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = userA.id
    clientA = await signIn(`dna-a-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'DNA A Org', org_slug: `dna-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientA.rpc('create_organization', {
      org_name: 'DNA B Org', org_slug: `dna-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: stage1 } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    openStageId = stage1!.id
    const { data: stage2 } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Qualificado', position: 1 }).select().single()
    secondOpenStageId = stage2!.id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato DNA' }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio DNA', pipeline_id: pipelineAId, stage_id: openStageId, contact_id: contact!.id })
      .select()
      .single()
    dealAId = deal!.id

    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Quente' }).select().single()
    tagAId = tag!.id
  })

  it('criar um negócio grava um evento "created"', async () => {
    const { data } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'created')
    expect(data).toHaveLength(1)
  })

  it('mudar a etapa grava um evento "stage_changed" com etapa antiga e nova', async () => {
    await clientA.from('deals').update({ stage_id: secondOpenStageId }).eq('id', dealAId)
    const { data } = await clientA.from('activity_log').select('payload').eq('record_id', dealAId).eq('event_type', 'stage_changed')
    expect(data).toHaveLength(1)
    expect(data![0].payload.old_value).toBe(openStageId)
    expect(data![0].payload.new_value).toBe(secondOpenStageId)
  })

  it('mudar o responsável grava um evento "owner_changed"', async () => {
    await clientA.from('deals').update({ owner_id: ownerId }).eq('id', dealAId)
    const { data } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'owner_changed')
    expect(data).toHaveLength(1)
  })

  it('anexar e remover uma tag grava "tag_added" e "tag_removed"', async () => {
    await clientA.from('deal_tags').insert({ deal_id: dealAId, tag_id: tagAId })
    const { data: added } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'tag_added')
    expect(added).toHaveLength(1)

    await clientA.from('deal_tags').delete().eq('deal_id', dealAId).eq('tag_id', tagAId)
    const { data: removed } = await clientA.from('activity_log').select('*').eq('record_id', dealAId).eq('event_type', 'tag_removed')
    expect(removed).toHaveLength(1)
  })

  it('cria uma nota para um negócio e rejeita nota entre organizações', async () => {
    const { data: note, error } = await clientA
      .from('notes')
      .insert({ organization_id: orgAId, record_type: 'deal', record_id: dealAId, author_id: ownerId, content: 'Nota do negócio' })
      .select()
      .single()
    expect(error).toBeNull()
    expect(note?.content).toBe('Nota do negócio')

    const { error: crossOrgError } = await clientA
      .from('notes')
      .insert({ organization_id: orgBId, record_type: 'deal', record_id: dealAId, author_id: ownerId, content: 'Nota cruzada' })
    expect(crossOrgError).not.toBeNull()
  })

  it('cria um valor de campo personalizado para um negócio e rejeita entre organizações', async () => {
    const { data: def } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgAId, entity_type: 'deal', name: 'Ticket médio', field_type: 'currency' })
      .select()
      .single()

    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: def!.id, record_id: dealAId, value: 1000 as never })
    expect(error).toBeNull()

    const { data: defB } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgBId, entity_type: 'deal', name: 'Campo B', field_type: 'text' })
      .select()
      .single()
    const { error: crossOrgError } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgBId, definition_id: defB!.id, record_id: dealAId, value: 'valor' as never })
    expect(crossOrgError).not.toBeNull()
  })
})
