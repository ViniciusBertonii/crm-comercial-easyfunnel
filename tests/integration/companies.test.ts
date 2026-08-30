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

describe('isolamento de companies entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let companyAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`comp-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`comp-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`comp-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`comp-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Empresa A Org', org_slug: `comp-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', {
      org_name: 'Empresa B Org', org_slug: `comp-b-org-${suffix}`,
    })

    const { data: company, error: errCompany } = await clientA
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Acme Ltda' })
      .select()
      .single()
    if (errCompany) throw errCompany
    companyAId = company.id
  })

  it('usuário A vê a empresa que criou', async () => {
    const { data } = await clientA.from('companies').select('*').eq('id', companyAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê a empresa da organização A', async () => {
    const { data } = await clientB.from('companies').select('*').eq('id', companyAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar a empresa da organização A', async () => {
    const { data } = await clientB
      .from('companies')
      .update({ name: 'Hackeado' })
      .eq('id', companyAId)
      .select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir empresa na organização A', async () => {
    const { error } = await clientB
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Empresa Falsa' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir a empresa da organização A', async () => {
    await clientB.from('companies').delete().eq('id', companyAId)
    const { data } = await clientA.from('companies').select('*').eq('id', companyAId)
    expect(data).toHaveLength(1)
  })
})
