import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { findDuplicatesWithClient } from '@/server/duplicates'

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

describe('findDuplicatesWithClient', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`dup-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`dup-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Dup Org', org_slug: `dup-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Existente', email: 'duplicado@teste.local' })
    await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Existente', phone: '11988887777' })
  })

  it('encontra lead existente pelo e-mail', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { email: 'duplicado@teste.local' })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ type: 'lead', name: 'Lead Existente' })
  })

  it('encontra contato existente pelo telefone', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { phone: '11988887777' })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ type: 'contact', name: 'Contato Existente' })
  })

  it('retorna lista vazia quando não há duplicidade', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { email: 'ninguem@teste.local' })
    expect(results).toEqual([])
  })
})
