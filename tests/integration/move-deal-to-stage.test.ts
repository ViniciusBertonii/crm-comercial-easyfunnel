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

describe('move_deal_to_stage', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let pipelineAId: string
  let openStageId: string
  let secondOpenStageId: string
  let wonStageId: string
  let lostStageId: string
  let otherPipelineStageId: string
  let dealAId: string
  let lossReasonId: string
  let otherOrgLossReasonId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`mdts-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`mdts-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`mdts-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`mdts-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'MDTS A Org', org_slug: `mdts-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientB.rpc('create_organization', {
      org_name: 'MDTS B Org', org_slug: `mdts-b-org-${suffix}`,
    })
    if (errB) throw errB
    const orgBId = (orgB as { id: string }).id

    const { data: otherOrgLossReason } = await clientB
      .from('loss_reasons').insert({ organization_id: orgBId, label: 'Motivo de outra org' }).select().single()
    otherOrgLossReasonId = otherOrgLossReason!.id

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    pipelineAId = pipeline!.id
    const { data: openStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Novo Lead', position: 0 }).select().single()
    openStageId = openStage!.id
    const { data: secondOpenStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Qualificado', position: 1 }).select().single()
    secondOpenStageId = secondOpenStage!.id
    const { data: wonStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Ganho', position: 2, stage_type: 'won' }).select().single()
    wonStageId = wonStage!.id
    const { data: lostStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipelineAId, name: 'Perdido', position: 3, stage_type: 'lost' }).select().single()
    lostStageId = lostStage!.id

    const { data: otherPipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Outro Pipeline' }).select().single()
    const { data: otherStage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: otherPipeline!.id, name: 'Etapa de outro pipeline', position: 0 }).select().single()
    otherPipelineStageId = otherStage!.id

    const { data: lossReason } = await clientA.from('loss_reasons').insert({ organization_id: orgAId, label: 'Preço' }).select().single()
    lossReasonId = lossReason!.id

    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato MDTS' }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio MDTS', pipeline_id: pipelineAId, stage_id: openStageId, contact_id: contact!.id })
      .select()
      .single()
    dealAId = deal!.id
  })

  it('move entre etapas abertas sem exigir motivo', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: secondOpenStageId })
    expect(error).toBeNull()
    expect(data.stage_id).toBe(secondOpenStageId)
    expect(data.closed_at).toBeNull()
  })

  it('rejeita mover para uma etapa "lost" sem motivo', async () => {
    const { error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: lostStageId })
    expect(error).not.toBeNull()
  })

  it('rejeita motivo de perda de outra organização', async () => {
    const { error } = await clientA.rpc('move_deal_to_stage', {
      p_deal_id: dealAId, p_stage_id: lostStageId, p_loss_reason_id: otherOrgLossReasonId,
    })
    expect(error).not.toBeNull()
  })

  it('move para "lost" com motivo, define loss_reason_id e closed_at', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', {
      p_deal_id: dealAId, p_stage_id: lostStageId, p_loss_reason_id: lossReasonId,
    })
    expect(error).toBeNull()
    expect(data.stage_id).toBe(lostStageId)
    expect(data.loss_reason_id).toBe(lossReasonId)
    expect(data.closed_at).not.toBeNull()
  })

  it('move de volta para uma etapa aberta limpa loss_reason_id e closed_at', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: openStageId })
    expect(error).toBeNull()
    expect(data.loss_reason_id).toBeNull()
    expect(data.closed_at).toBeNull()
  })

  it('move para "won" sem motivo e define closed_at', async () => {
    const { data, error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: wonStageId })
    expect(error).toBeNull()
    expect(data.closed_at).not.toBeNull()
    expect(data.loss_reason_id).toBeNull()
  })

  it('rejeita uma etapa de outro pipeline da mesma organização', async () => {
    const { error } = await clientA.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: otherPipelineStageId })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue mover um negócio da organização A', async () => {
    const { error } = await clientB.rpc('move_deal_to_stage', { p_deal_id: dealAId, p_stage_id: openStageId })
    expect(error).not.toBeNull()
  })
})
