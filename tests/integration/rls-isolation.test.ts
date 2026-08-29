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
  // Cada cliente precisa de uma sessão isolada: sem isso, os dois clientes
  // (usuário A e usuário B) compartilhariam o mesmo localStorage do jsdom e a
  // sessão de um sobrescreveria a do outro, invalidando o teste de isolamento.
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('isolamento de RLS entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`org-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`org-b-${suffix}@teste.local`, 'senha-teste-123')

    clientA = await signIn(`org-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`org-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Organização A',
      org_slug: `org-a-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientB.rpc('create_organization', {
      org_name: 'Organização B',
      org_slug: `org-b-${suffix}`,
    })
  })

  it('usuário B não vê a organização A em um select', async () => {
    const { data } = await clientB.from('organizations').select('*').eq('id', orgAId)
    expect(data).toEqual([])
  })

  it('usuário B não vê memberships da organização A', async () => {
    const { data } = await clientB.from('memberships').select('*').eq('organization_id', orgAId)
    expect(data).toEqual([])
  })

  it('usuário A consegue ver e gerenciar a organização A', async () => {
    const { data } = await clientA.from('organizations').select('*').eq('id', orgAId)
    expect(data).toHaveLength(1)
  })

  it('create_invitation falha para quem não é admin da organização alvo', async () => {
    const { error } = await clientB.rpc('create_invitation', {
      p_organization_id: orgAId,
      p_email: 'intruso@teste.local',
      p_role: 'vendedor',
    })
    expect(error).not.toBeNull()
  })

  it('usuário não autenticado (anon) recebe erro de permissão explícito ao chamar as RPCs, não um erro incidental', async () => {
    const anon = createClient(url, anonKey, { auth: { persistSession: false } })

    const { error: errOrg } = await anon.rpc('create_organization', {
      org_name: 'Org Anônima',
      org_slug: `org-anon-${Date.now()}`,
    })
    expect(errOrg?.code).toBe('42501')

    const { error: errInv } = await anon.rpc('create_invitation', {
      p_organization_id: orgAId,
      p_email: 'intruso@teste.local',
      p_role: 'vendedor',
    })
    expect(errInv?.code).toBe('42501')

    const { error: errAccept } = await anon.rpc('accept_invitation', {
      p_token: '00000000-0000-0000-0000-000000000000',
    })
    expect(errAccept?.code).toBe('42501')
  })
})
