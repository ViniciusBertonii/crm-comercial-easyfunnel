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

describe('validação cross-org de ownership em deals', () => {
  let userBothOrgs: ReturnType<typeof createClient>
  let orgCId: string
  let orgDId: string
  let pipelineCId: string
  let stageCId: string
  let pipelineC2Id: string
  let stageC2Id: string
  let contactCId: string
  let companyCId: string
  let lossReasonCId: string
  let pipelineDId: string
  let stageDId: string
  let contactDId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const email = `cross-org-user-${suffix}@teste.local`
    await createConfirmedUser(email, 'senha-teste-123')
    userBothOrgs = await signIn(email, 'senha-teste-123')

    // Criar organização C
    const { data: orgC, error: errC } = await userBothOrgs.rpc('create_organization', {
      org_name: 'Cross Org C', org_slug: `cross-org-c-${suffix}`,
    })
    if (errC) throw errC
    orgCId = (orgC as { id: string }).id

    // Criar organização D (usuário já é membro de ambas)
    const { data: orgD, error: errD } = await userBothOrgs.rpc('create_organization', {
      org_name: 'Cross Org D', org_slug: `cross-org-d-${suffix}`,
    })
    if (errD) throw errD
    orgDId = (orgD as { id: string }).id

    // Em Org C: pipeline 1, stage 1, contact, company, loss_reason
    const { data: pipelineC } = await userBothOrgs
      .from('pipelines').insert({ organization_id: orgCId, name: 'Pipeline C' }).select().single()
    pipelineCId = pipelineC!.id
    const { data: stageC } = await userBothOrgs
      .from('pipeline_stages').insert({ pipeline_id: pipelineCId, name: 'Stage C', position: 0 }).select().single()
    stageCId = stageC!.id

    // Em Org C: pipeline 2 (mesmo org, pipeline diferente) com seu stage
    const { data: pipelineC2 } = await userBothOrgs
      .from('pipelines').insert({ organization_id: orgCId, name: 'Pipeline C Alternate' }).select().single()
    pipelineC2Id = pipelineC2!.id
    const { data: stageC2 } = await userBothOrgs
      .from('pipeline_stages').insert({ pipeline_id: pipelineC2Id, name: 'Stage C2', position: 0 }).select().single()
    stageC2Id = stageC2!.id

    const { data: contactC } = await userBothOrgs
      .from('contacts').insert({ organization_id: orgCId, name: 'Contact C' }).select().single()
    contactCId = contactC!.id
    const { data: companyC } = await userBothOrgs
      .from('companies').insert({ organization_id: orgCId, name: 'Company C' }).select().single()
    companyCId = companyC!.id
    const { data: lossReasonC } = await userBothOrgs
      .from('loss_reasons').insert({ organization_id: orgCId, label: 'Lost to competitor' }).select().single()
    lossReasonCId = lossReasonC!.id

    // Em Org D: pipeline, stage, contact
    const { data: pipelineD } = await userBothOrgs
      .from('pipelines').insert({ organization_id: orgDId, name: 'Pipeline D' }).select().single()
    pipelineDId = pipelineD!.id
    const { data: stageD } = await userBothOrgs
      .from('pipeline_stages').insert({ pipeline_id: pipelineDId, name: 'Stage D', position: 0 }).select().single()
    stageDId = stageD!.id
    const { data: contactD } = await userBothOrgs
      .from('contacts').insert({ organization_id: orgDId, name: 'Contact D' }).select().single()
    contactDId = contactD!.id
  })

  it('aceita um negócio com pipeline/stage/contato/empresa/motivo todos da mesma organização', async () => {
    const { error } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal C - valido',
        pipeline_id: pipelineCId,
        stage_id: stageCId,
        contact_id: contactCId,
        company_id: companyCId,
        loss_reason_id: lossReasonCId,
      })
    expect(error).toBeNull()
  })

  it('rejeita um negócio se pipeline_id for de organização diferente', async () => {
    const { error } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal cross-org pipeline',
        pipeline_id: pipelineDId, // pipeline da org D
        stage_id: stageCId,
        contact_id: contactCId,
      })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/Pipeline não pertence a esta organização|não pertence/i)
  })

  it('rejeita um negócio se stage_id for de pipeline diferente', async () => {
    const { error } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal cross-pipeline stage',
        pipeline_id: pipelineCId,
        stage_id: stageDId, // stage da pipeline D (org diferente)
        contact_id: contactCId,
      })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/Etapa não pertence ao pipeline|não pertence/i)
  })

  it('rejeita um negócio se stage_id for de outro pipeline da MESMA organização', async () => {
    // Este teste valida que o trigger checa pipeline_id, não organização
    // Um check por organização "acertaria por acaso" no teste anterior (stageDId é de org D)
    // Mas este teste força a validação correta: stage de pipelineC2, negócio de pipelineC
    const { error } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal with stage from different pipeline in same org',
        pipeline_id: pipelineCId,
        stage_id: stageC2Id, // stage de pipelineC2 (mesma org orgCId, mas pipeline diferente)
        contact_id: contactCId,
      })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/Etapa não pertence ao pipeline|não pertence/i)
  })

  it('rejeita um negócio se contact_id for de organização diferente', async () => {
    const { error } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal cross-org contact',
        pipeline_id: pipelineCId,
        stage_id: stageCId,
        contact_id: contactDId, // contato da org D
      })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/Contato não pertence a esta organização|não pertence/i)
  })

  it('rejeita um negócio se company_id for de organização diferente', async () => {
    const { data: companyD } = await userBothOrgs
      .from('companies').insert({ organization_id: orgDId, name: 'Company D' }).select().single()

    const { error } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal cross-org company',
        pipeline_id: pipelineCId,
        stage_id: stageCId,
        contact_id: contactCId,
        company_id: companyD!.id, // empresa da org D
      })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/Empresa não pertence a esta organização|não pertence/i)
  })

  it('rejeita um negócio se loss_reason_id for de organização diferente', async () => {
    const { data: lossReasonD } = await userBothOrgs
      .from('loss_reasons').insert({ organization_id: orgDId, label: 'Lost in D' }).select().single()

    const { error } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal cross-org loss reason',
        pipeline_id: pipelineCId,
        stage_id: stageCId,
        contact_id: contactCId,
        loss_reason_id: lossReasonD!.id, // motivo da org D
      })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/Motivo de perda não pertence a esta organização|não pertence/i)
  })

  it('validação de ownership também funciona em UPDATE', async () => {
    const { data: deal } = await userBothOrgs
      .from('deals')
      .insert({
        organization_id: orgCId,
        title: 'Deal to update',
        pipeline_id: pipelineCId,
        stage_id: stageCId,
        contact_id: contactCId,
      })
      .select()
      .single()

    const { error } = await userBothOrgs
      .from('deals')
      .update({ pipeline_id: pipelineDId })
      .eq('id', deal!.id)

    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/Pipeline não pertence a esta organização|não pertence/i)
  })
})
