import { describe, it, expect } from 'vitest'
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

const MINIMAL_GRAPH = { nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }

async function setupPipelineAndDeal(client: ReturnType<typeof createClient>, orgId: string) {
  const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
  const { data: stages } = await client.from('pipeline_stages').insert([
    { pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' },
    { pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' },
    { pipeline_id: pipeline!.id, name: 'Perdido', position: 2, stage_type: 'lost' },
  ]).select()
  const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
  const openStage = stages!.find((s) => s.stage_type === 'open')!
  const { data: deal } = await client.from('deals').insert({
    organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: openStage.id, contact_id: contact!.id,
  }).select().single()
  return { deal: deal!, stages: stages!, pipeline: pipeline! }
}

describe('automation_move_stage', () => {
  it('move para etapa aberta sem exigir motivo de perda', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-mv-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'MV A', org_slug: `mv-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { deal, stages } = await setupPipelineAndDeal(client, orgId)
    const wonStage = stages.find((s) => s.stage_type === 'won')!

    const { data: updated, error } = await admin.rpc('automation_move_stage', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: wonStage.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).toBeNull()
    expect(updated.stage_id).toBe(wonStage.id)
    expect(updated.closed_at).not.toBeNull()
  })

  it('rejeita mover para etapa de perda sem motivo', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-mv-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'MV B', org_slug: `mv-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { deal, stages } = await setupPipelineAndDeal(client, orgId)
    const lostStage = stages.find((s) => s.stage_type === 'lost')!

    const { error } = await admin.rpc('automation_move_stage', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: lostStage.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })

  it('propaga root_event_id e incrementa depth na cascata via automation.context', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-mv-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'MV C', org_slug: `mv-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { deal, stages } = await setupPipelineAndDeal(client, orgId)
    const wonStage = stages.find((s) => s.stage_type === 'won')!

    // Automação que reage ao próprio efeito da RPC (deal_won) — não é chamada pela RPC, só precisa
    // existir para a trigger de enfileiramento (Task 7) ter o que casar.
    const { data: reactAutomation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Reage a ganho', trigger_type: 'deal_won', graph: MINIMAL_GRAPH,
    }).select().single()

    const rootEventId = crypto.randomUUID()
    const { error } = await admin.rpc('automation_move_stage', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: wonStage.id, p_root_event_id: rootEventId, p_depth: 2,
    })
    expect(error).toBeNull()

    const { data: jobs } = await admin.from('automation_jobs')
      .select('depth, root_event_id').eq('automation_id', reactAutomation!.id).eq('record_id', deal.id)
    expect(jobs).toHaveLength(1)
    expect(jobs![0].depth).toBe(3)
    expect(jobs![0].root_event_id).toBe(rootEventId)
  })

  it('rejeita quando o negócio não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-d1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-mv-d1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-mv-d2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-mv-d2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'MV D1', org_slug: `mv-d1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'MV D2', org_slug: `mv-d2-${suffix}` })
    const { deal, stages } = await setupPipelineAndDeal(client1, (org1 as { id: string }).id)
    const wonStage = stages.find((s) => s.stage_type === 'won')!

    const { error } = await admin.rpc('automation_move_stage', {
      p_organization_id: (org2 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: wonStage.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })

  it('rejeita cliente autenticado comum chamando automation_move_stage diretamente', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-mv-e-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-mv-e-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'MV E', org_slug: `mv-e-${suffix}` })
    const orgId = (org as { id: string }).id
    const { deal, stages } = await setupPipelineAndDeal(client, orgId)
    const wonStage = stages.find((s) => s.stage_type === 'won')!

    const { error } = await client.rpc('automation_move_stage', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_deal_id: deal.id,
      p_stage_id: wonStage.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })
})
