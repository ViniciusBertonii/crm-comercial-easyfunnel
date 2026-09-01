import { describe, it, expect } from 'vitest'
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

const MINIMAL_GRAPH = {
  nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }],
  edges: [],
}

describe('automations — schema e RLS', () => {
  it('organização A não vê nem edita automação da organização B', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`auto-a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`auto-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`auto-b-${suffix}@teste.local`, 'senha-teste-123')
    const clientB = await signIn(`auto-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'Auto A', org_slug: `auto-a-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Auto B', org_slug: `auto-b-${suffix}` })

    const { data: automation, error: insertError } = await clientA
      .from('automations')
      .insert({ organization_id: orgAId, name: 'Lead novo', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
      .select()
      .single()
    expect(insertError).toBeNull()
    expect(automation!.is_active).toBe(true)
    expect(automation!.run_count).toBe(0)

    const { data: seenByB } = await clientB.from('automations').select('*').eq('id', automation!.id)
    expect(seenByB).toEqual([])

    const { error: updateByBError } = await clientB
      .from('automations').update({ name: 'invasão' }).eq('id', automation!.id)
    // RLS silenciosamente não afeta linhas (0 rows), não retorna erro — a prova real é que o nome
    // não mudou quando lido de volta pela org A.
    expect(updateByBError).toBeNull()
    const { data: afterAttempt } = await clientA.from('automations').select('name').eq('id', automation!.id).single()
    expect(afterAttempt!.name).toBe('Lead novo')
  })

  it('insert direto com organization_id de outra org falha na RLS', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`auto-c-${suffix}@teste.local`, 'senha-teste-123')
    const clientC = await signIn(`auto-c-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`auto-d-${suffix}@teste.local`, 'senha-teste-123')
    const clientD = await signIn(`auto-d-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgC } = await clientC.rpc('create_organization', { org_name: 'Auto C', org_slug: `auto-c-${suffix}` })
    await clientD.rpc('create_organization', { org_name: 'Auto D', org_slug: `auto-d-${suffix}` })
    const orgCId = (orgC as { id: string }).id

    const { error } = await clientD
      .from('automations')
      .insert({ organization_id: orgCId, name: 'invasão', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
    expect(error).not.toBeNull()
  })
})

describe('automation_jobs / automation_runs / automation_round_robin_state — RLS', () => {
  it('automation_jobs e automation_round_robin_state são totalmente invisíveis para um usuário autenticado', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`ajr-a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`ajr-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'AJR A', org_slug: `ajr-a-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const { data: automation } = await clientA
      .from('automations')
      .insert({ organization_id: orgAId, name: 'X', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
      .select().single()

    await admin.from('automation_jobs').insert({
      organization_id: orgAId, automation_id: automation!.id, record_type: 'lead',
      record_id: crypto.randomUUID(), root_event_id: crypto.randomUUID(),
    })

    await admin.from('automation_round_robin_state').insert({ automation_id: automation!.id, node_id: 'n1' })

    const { data: seenJobs } = await clientA.from('automation_jobs').select('*')
    expect(seenJobs).toEqual([])

    const { data: seenState } = await clientA.from('automation_round_robin_state').select('*')
    expect(seenState).toEqual([])
  })

  it('automation_runs: organização A lê as próprias execuções, não as da B', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`ajr-b1-${suffix}@teste.local`, 'senha-teste-123')
    const clientB1 = await signIn(`ajr-b1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`ajr-b2-${suffix}@teste.local`, 'senha-teste-123')
    const clientB2 = await signIn(`ajr-b2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgB1 } = await clientB1.rpc('create_organization', { org_name: 'AJR B1', org_slug: `ajr-b1-${suffix}` })
    const orgB1Id = (orgB1 as { id: string }).id
    const { data: orgB2 } = await clientB2.rpc('create_organization', { org_name: 'AJR B2', org_slug: `ajr-b2-${suffix}` })
    const orgB2Id = (orgB2 as { id: string }).id

    const { data: automation } = await clientB1
      .from('automations')
      .insert({ organization_id: orgB1Id, name: 'Y', trigger_type: 'lead_created', graph: MINIMAL_GRAPH })
      .select().single()

    await admin.from('automation_runs').insert({
      organization_id: orgB1Id, automation_id: automation!.id, record_type: 'lead',
      record_id: crypto.randomUUID(), root_event_id: crypto.randomUUID(), status: 'success',
    })

    const { data: seenByOwner } = await clientB1.from('automation_runs').select('*').eq('automation_id', automation!.id)
    expect(seenByOwner).toHaveLength(1)

    const { data: seenByOther } = await clientB2.from('automation_runs').select('*').eq('automation_id', automation!.id)
    expect(seenByOther).toEqual([])
  })
})
