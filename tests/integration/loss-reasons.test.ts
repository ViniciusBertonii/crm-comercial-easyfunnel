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

describe('isolamento de loss_reasons entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let reasonAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`lr-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`lr-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`lr-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`lr-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'LR A Org', org_slug: `lr-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'LR B Org', org_slug: `lr-b-org-${suffix}` })

    const { data: reason, error: errReason } = await clientA
      .from('loss_reasons')
      .insert({ organization_id: orgAId, label: 'Preço' })
      .select()
      .single()
    if (errReason) throw errReason
    reasonAId = reason.id
  })

  it('usuário A vê o motivo que criou', async () => {
    const { data } = await clientA.from('loss_reasons').select('*').eq('id', reasonAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê o motivo da organização A', async () => {
    const { data } = await clientB.from('loss_reasons').select('*').eq('id', reasonAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o motivo da organização A', async () => {
    const { data } = await clientB.from('loss_reasons').update({ label: 'Hackeado' }).eq('id', reasonAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir motivo na organização A', async () => {
    const { error } = await clientB.from('loss_reasons').insert({ organization_id: orgAId, label: 'Motivo falso' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir o motivo da organização A', async () => {
    await clientB.from('loss_reasons').delete().eq('id', reasonAId)
    const { data } = await clientA.from('loss_reasons').select('*').eq('id', reasonAId)
    expect(data).toHaveLength(1)
  })
})
