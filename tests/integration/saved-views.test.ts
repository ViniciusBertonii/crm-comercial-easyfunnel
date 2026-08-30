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

describe('saved_views: pessoais e isoladas por organização', () => {
  let clientA1: ReturnType<typeof createClient>
  let clientA2: ReturnType<typeof createClient>
  let orgAId: string
  let viewId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`view-a1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`view-a2-${suffix}@teste.local`, 'senha-teste-123')
    clientA1 = await signIn(`view-a1-${suffix}@teste.local`, 'senha-teste-123')
    clientA2 = await signIn(`view-a2-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA1.rpc('create_organization', {
      org_name: 'View Org', org_slug: `view-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id

    // clientA2 entra na mesma organização como segundo membro, via convite direto de teste
    // (mesma técnica usada pelos testes de invitations da Fase 0: cria membership via admin).
    const { data: userA2 } = await clientA2.auth.getUser()
    await admin.from('memberships').insert({ organization_id: orgAId, user_id: userA2.user!.id, role: 'vendedor' })

    const { data: view, error: errView } = await clientA1
      .from('saved_views')
      .insert({
        organization_id: orgAId, owner_id: (await clientA1.auth.getUser()).data.user!.id,
        entity_type: 'lead', name: 'Meus leads quentes',
        filters: { combinator: 'and', conditions: [{ field: 'temperature', operator: 'eq', value: 'quente' }] },
        columns: { visible: ['name', 'phone', 'owner_id'], order: ['name', 'phone', 'owner_id'], widths: {} },
        sort: { field: 'created_at', direction: 'desc' },
      })
      .select()
      .single()
    if (errView) throw errView
    viewId = view.id
  })

  it('o dono vê a própria view', async () => {
    const { data } = await clientA1.from('saved_views').select('*').eq('id', viewId)
    expect(data).toHaveLength(1)
  })

  it('outro membro da MESMA organização não vê a view pessoal do colega', async () => {
    const { data } = await clientA2.from('saved_views').select('*').eq('id', viewId)
    expect(data).toEqual([])
  })

  it('outro membro da mesma organização não consegue excluir a view pessoal do colega', async () => {
    await clientA2.from('saved_views').delete().eq('id', viewId)
    const { data } = await clientA1.from('saved_views').select('*').eq('id', viewId)
    expect(data).toHaveLength(1)
  })
})
