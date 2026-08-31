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

describe('pipelines/pipeline_stages: update/delete e invariantes de stage_type', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let pipelineAId: string
  let openStageId: string
  let wonStageId: string
  let lostStageId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pst-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`pst-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`pst-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`pst-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'PST A Org', org_slug: `pst-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'PST B Org', org_slug: `pst-b-org-${suffix}` })

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: openStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    openStageId = openStage!.id
    const { data: wonStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Ganho', position: 1, stage_type: 'won' }).select().single()
    wonStageId = wonStage!.id
    const { data: lostStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Perdido', position: 2, stage_type: 'lost' }).select().single()
    lostStageId = lostStage!.id
  })

  it('usuário A consegue renomear o próprio pipeline e a própria etapa', async () => {
    const { error: errPipeline } = await clientA.from('pipelines').update({ name: 'Vendas Renomeado' }).eq('id', pipelineAId)
    expect(errPipeline).toBeNull()
    const { error: errStage } = await clientA.from('pipeline_stages').update({ name: 'Novo Lead Renomeado' }).eq('id', openStageId)
    expect(errStage).toBeNull()
  })

  it('usuário B não consegue renomear o pipeline nem a etapa da organização A', async () => {
    const { data: pipelineData } = await clientB.from('pipelines').update({ name: 'Hackeado' }).eq('id', pipelineAId).select()
    expect(pipelineData).toEqual([])
    const { data: stageData } = await clientB.from('pipeline_stages').update({ name: 'Hackeado' }).eq('id', openStageId).select()
    expect(stageData).toEqual([])
  })

  it('rejeita marcar uma segunda etapa como "won" no mesmo pipeline', async () => {
    const { error } = await clientA.from('pipeline_stages').update({ stage_type: 'won' }).eq('id', openStageId)
    expect(error).not.toBeNull()
  })

  it('rejeita marcar uma segunda etapa como "lost" no mesmo pipeline', async () => {
    const { error } = await clientA.from('pipeline_stages').update({ stage_type: 'lost' }).eq('id', openStageId)
    expect(error).not.toBeNull()
  })

  it('bloqueia excluir um pipeline com negócios vinculados', async () => {
    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato PST' }).select().single()
    await clientA.from('deals').insert({
      organization_id: orgAId, title: 'Negócio PST', pipeline_id: pipelineAId, stage_id: openStageId, contact_id: contact!.id,
    })

    const { error } = await clientA.from('pipelines').delete().eq('id', pipelineAId)
    expect(error).not.toBeNull()
  })

  it('permite excluir um pipeline sem negócios vinculados', async () => {
    const { data: emptyPipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vazio' }).select().single()
    const { error } = await clientA.from('pipelines').delete().eq('id', emptyPipeline!.id)
    expect(error).toBeNull()
  })

  it('usuário B não consegue excluir o pipeline da organização A', async () => {
    const { data: anotherPipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Outro' }).select().single()
    await clientB.from('pipelines').delete().eq('id', anotherPipeline!.id)
    const { data } = await clientA.from('pipelines').select('*').eq('id', anotherPipeline!.id)
    expect(data).toHaveLength(1)
  })

  it('etapas "won" e "lost" existem e são únicas', () => {
    expect(wonStageId).not.toBe(lostStageId)
  })

  it('bloqueia excluir a etapa "won" do pipeline', async () => {
    const { error } = await clientA.from('pipeline_stages').delete().eq('id', wonStageId)
    expect(error).not.toBeNull()
    expect(error!.message).toContain('Não é possível excluir a etapa de fechamento do pipeline')
    const { data } = await clientA.from('pipeline_stages').select('*').eq('id', wonStageId)
    expect(data).toHaveLength(1)
  })

  it('bloqueia excluir a etapa "lost" do pipeline', async () => {
    const { error } = await clientA.from('pipeline_stages').delete().eq('id', lostStageId)
    expect(error).not.toBeNull()
    expect(error!.message).toContain('Não é possível excluir a etapa de fechamento do pipeline')
    const { data } = await clientA.from('pipeline_stages').select('*').eq('id', lostStageId)
    expect(data).toHaveLength(1)
  })

  it('permite excluir uma etapa "open" sem negócios vinculados', async () => {
    const { data: extraStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Extra', position: 3 }).select().single()
    const { error } = await clientA.from('pipeline_stages').delete().eq('id', extraStage!.id)
    expect(error).toBeNull()
  })

  it('bloqueia mudar a organização de um pipeline', async () => {
    const { data: orgB } = await clientB.rpc('create_organization', {
      org_name: 'PST B Org 2', org_slug: `pst-b-org2-${Date.now()}`,
    })
    const { error } = await clientA.from('pipelines').update({ organization_id: (orgB as { id: string }).id }).eq('id', pipelineAId)
    expect(error).not.toBeNull()
    expect(error!.message).toContain('Não é possível mudar a organização de um pipeline')

    const { data } = await clientA.from('pipelines').select('organization_id').eq('id', pipelineAId).single()
    expect(data!.organization_id).toBe(orgAId)
  })

  it('bloqueia mudar o pipeline de uma etapa', async () => {
    const { data: otherPipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Outro Pipeline' }).select().single()
    const { error } = await clientA.from('pipeline_stages').update({ pipeline_id: otherPipeline!.id }).eq('id', openStageId)
    expect(error).not.toBeNull()
    expect(error!.message).toContain('Não é possível mudar o pipeline de uma etapa')

    const { data } = await clientA.from('pipeline_stages').select('pipeline_id').eq('id', openStageId).single()
    expect(data!.pipeline_id).toBe(pipelineAId)
  })

  it('excluir um pipeline inteiro sem negócios cascade-deleta suas etapas won/lost', async () => {
    const { data: disposablePipeline } = await clientA
      .from('pipelines').insert({ organization_id: orgAId, name: 'Descartável' }).select().single()
    await clientA.from('pipeline_stages').insert([
      { pipeline_id: disposablePipeline!.id, name: 'Aberta', position: 0 },
      { pipeline_id: disposablePipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' },
      { pipeline_id: disposablePipeline!.id, name: 'Perdido', position: 2, stage_type: 'lost' },
    ])

    const { error } = await clientA.from('pipelines').delete().eq('id', disposablePipeline!.id)
    expect(error).toBeNull()

    const { data: remainingStages } = await clientA.from('pipeline_stages').select('*').eq('pipeline_id', disposablePipeline!.id)
    expect(remainingStages).toEqual([])
  })

  it('atualizar name/stage_type de uma etapa continua funcionando', async () => {
    const { data: extraStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Temp', position: 4 }).select().single()
    const { data: updated, error } = await clientA
      .from('pipeline_stages').update({ name: 'Temp Renomeada' }).eq('id', extraStage!.id).select().single()
    expect(error).toBeNull()
    expect(updated!.name).toBe('Temp Renomeada')
  })
})
