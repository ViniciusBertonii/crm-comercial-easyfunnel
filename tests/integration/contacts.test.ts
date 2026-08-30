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

describe('isolamento de contacts entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let contactAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`contact-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`contact-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`contact-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`contact-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Contact A Org', org_slug: `contact-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', {
      org_name: 'Contact B Org', org_slug: `contact-b-org-${suffix}`,
    })

    const { data: contact, error: errContact } = await clientA
      .from('contacts')
      .insert({ organization_id: orgAId, name: 'João Lima' })
      .select()
      .single()
    if (errContact) throw errContact
    contactAId = contact.id
  })

  it('usuário B não vê o contato da organização A', async () => {
    const { data } = await clientB.from('contacts').select('*').eq('id', contactAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o contato da organização A', async () => {
    const { data } = await clientB.from('contacts').update({ name: 'Hackeado' }).eq('id', contactAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir contato na organização A', async () => {
    const { error } = await clientB
      .from('contacts')
      .insert({ organization_id: orgAId, name: 'Contato Falso' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir o contato da organização A', async () => {
    await clientB.from('contacts').delete().eq('id', contactAId)
    const { data } = await clientA.from('contacts').select('*').eq('id', contactAId)
    expect(data).toHaveLength(1)
  })
})
