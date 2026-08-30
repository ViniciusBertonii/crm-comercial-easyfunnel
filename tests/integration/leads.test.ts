// tests/integration/leads.test.ts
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

describe('isolamento de leads entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`lead-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`lead-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`lead-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`lead-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Lead A Org', org_slug: `lead-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', {
      org_name: 'Lead B Org', org_slug: `lead-b-org-${suffix}`,
    })

    const { data: lead, error: errLead } = await clientA
      .from('leads')
      .insert({ organization_id: orgAId, name: 'Maria Souza' })
      .select()
      .single()
    if (errLead) throw errLead
    leadAId = lead.id
  })

  it('valores padrão de status e temperatura são aplicados', async () => {
    const { data } = await clientA.from('leads').select('status, temperature').eq('id', leadAId).single()
    expect(data?.status).toBe('novo')
    expect(data?.temperature).toBe('morno')
  })

  it('usuário B não vê o lead da organização A', async () => {
    const { data } = await clientB.from('leads').select('*').eq('id', leadAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o lead da organização A', async () => {
    const { data } = await clientB.from('leads').update({ name: 'Hackeado' }).eq('id', leadAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir lead na organização A', async () => {
    const { error } = await clientB.from('leads').insert({ organization_id: orgAId, name: 'Lead Falso' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir o lead da organização A', async () => {
    await clientB.from('leads').delete().eq('id', leadAId)
    const { data } = await clientA.from('leads').select('*').eq('id', leadAId)
    expect(data).toHaveLength(1)
  })
})
