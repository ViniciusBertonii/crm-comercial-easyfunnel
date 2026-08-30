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

describe('activity_log: eventos automáticos e isolamento', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string
  let tagAId: string
  let ownerId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const userA = await createConfirmedUser(`log-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`log-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`log-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`log-b-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = userA.id

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Log A Org', org_slug: `log-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Log B Org', org_slug: `log-b-org-${suffix}` })

    const { data: tag } = await clientA
      .from('tags')
      .insert({ organization_id: orgAId, name: 'VIP' })
      .select()
      .single()
    tagAId = tag!.id

    const { data: lead } = await clientA
      .from('leads')
      .insert({ organization_id: orgAId, name: 'Lead Log' })
      .select()
      .single()
    leadAId = lead!.id
  })

  it('criar um lead grava um evento "created"', async () => {
    const { data } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'created')
    expect(data).toHaveLength(1)
  })

  it('mudar o responsável grava um evento "owner_changed" com valores antigo/novo', async () => {
    await clientA.from('leads').update({ owner_id: ownerId }).eq('id', leadAId)
    const { data } = await clientA
      .from('activity_log')
      .select('payload')
      .eq('record_id', leadAId)
      .eq('event_type', 'owner_changed')
    expect(data).toHaveLength(1)
    expect(data![0].payload.new_value).toBe(ownerId)
    expect(data![0].payload.old_value).toBeNull()
  })

  it('mudar o status grava um evento "status_changed"', async () => {
    await clientA.from('leads').update({ status: 'contatado' }).eq('id', leadAId)
    const { data } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'status_changed')
    expect(data).toHaveLength(1)
  })

  it('anexar e remover uma tag grava "tag_added" e "tag_removed"', async () => {
    await clientA.from('lead_tags').insert({ lead_id: leadAId, tag_id: tagAId })
    const { data: added } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'tag_added')
    expect(added).toHaveLength(1)

    await clientA.from('lead_tags').delete().eq('lead_id', leadAId).eq('tag_id', tagAId)
    const { data: removed } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'tag_removed')
    expect(removed).toHaveLength(1)
  })

  it('usuário B não vê activity_log da organização A', async () => {
    const { data } = await clientB.from('activity_log').select('*').eq('record_id', leadAId)
    expect(data).toEqual([])
  })

  it('cliente autenticado não consegue inserir direto em activity_log (só triggers escrevem)', async () => {
    const { error } = await clientA
      .from('activity_log')
      .insert({ organization_id: orgAId, record_type: 'lead', record_id: leadAId, event_type: 'created', payload: {} })
    expect(error).not.toBeNull()
  })
})
