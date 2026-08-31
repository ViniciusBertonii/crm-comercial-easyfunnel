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

describe('isolamento de deals entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let pipelineAId: string
  let stageAId: string
  let contactAId: string
  let dealAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`deal-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`deal-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`deal-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`deal-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Deal A Org', org_slug: `deal-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Deal B Org', org_slug: `deal-b-org-${suffix}` })

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: stage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    stageAId = stage!.id
    const { data: contact } = await clientA
      .from('contacts').insert({ organization_id: orgAId, name: 'Contato Deal A' }).select().single()
    contactAId = contact!.id

    const { data: deal, error: errDeal } = await clientA
      .from('deals')
      .insert({
        organization_id: orgAId, title: 'Negócio A', pipeline_id: pipelineAId, stage_id: stageAId, contact_id: contactAId,
      })
      .select()
      .single()
    if (errDeal) throw errDeal
    dealAId = deal.id
  })

  it('usuário A vê o negócio que criou', async () => {
    const { data } = await clientA.from('deals').select('*').eq('id', dealAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê o negócio da organização A', async () => {
    const { data } = await clientB.from('deals').select('*').eq('id', dealAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar o negócio da organização A', async () => {
    const { data } = await clientB.from('deals').update({ title: 'Hackeado' }).eq('id', dealAId).select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue excluir o negócio da organização A', async () => {
    await clientB.from('deals').delete().eq('id', dealAId)
    const { data } = await clientA.from('deals').select('*').eq('id', dealAId)
    expect(data).toHaveLength(1)
  })

  it('rejeita um negócio sem contato e sem empresa', async () => {
    const { error } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio sem vínculo', pipeline_id: pipelineAId, stage_id: stageAId })
    expect(error).not.toBeNull()
  })

  it('aceita um negócio só com empresa (sem contato)', async () => {
    const { data: company } = await clientA
      .from('companies').insert({ organization_id: orgAId, name: 'Empresa Deal A' }).select().single()
    const { error } = await clientA
      .from('deals')
      .insert({
        organization_id: orgAId, title: 'Negócio com empresa', pipeline_id: pipelineAId, stage_id: stageAId, company_id: company!.id,
      })
    expect(error).toBeNull()
  })
})
