import { describe, it, expect } from 'vitest'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

const MINIMAL_GRAPH = { nodes: [{ id: 't1', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }

describe('enqueue_automation_jobs_from_activity', () => {
  it('lead criado enfileira job só para automação lead_created ativa da mesma org', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`enq-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`enq-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'ENQ A', org_slug: `enq-a-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Lead novo', trigger_type: 'lead_created', graph: MINIMAL_GRAPH,
    }).select().single()
    // automação inativa não deve gerar job
    await client.from('automations').insert({
      organization_id: orgId, name: 'Inativa', trigger_type: 'lead_created', graph: MINIMAL_GRAPH, is_active: false,
    })

    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L1' }).select().single()

    const { data: jobs } = await admin.from('automation_jobs').select('*').eq('record_id', lead!.id)
    expect(jobs).toHaveLength(1)
    expect(jobs![0].automation_id).toBe(automation!.id)
    expect(jobs![0].depth).toBe(0)
    expect(jobs![0].status).toBe('pending')
  })

  it('deal ganho deriva deal_won a partir de new_stage_type, não deal_stage_changed', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`enq-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`enq-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'ENQ B', org_slug: `enq-b-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: wonAutomation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Ganho', trigger_type: 'deal_won', graph: MINIMAL_GRAPH,
    }).select().single()
    const { data: stageChangedAutomation } = await client.from('automations').insert({
      organization_id: orgId, name: 'Mudou etapa', trigger_type: 'deal_stage_changed', graph: MINIMAL_GRAPH,
    }).select().single()

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stages } = await client.from('pipeline_stages').insert([
      { pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' },
      { pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' },
    ]).select()
    const openStage = stages!.find((s) => s.stage_type === 'open')!
    const wonStage = stages!.find((s) => s.stage_type === 'won')!
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: openStage.id, contact_id: contact!.id,
    }).select().single()

    await client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: wonStage.id })

    const { data: jobs } = await admin.from('automation_jobs').select('automation_id').eq('record_id', deal!.id)
    const automationIds = jobs!.map((j) => j.automation_id)
    expect(automationIds).toContain(wonAutomation!.id)
    expect(automationIds).not.toContain(stageChangedAutomation!.id)
  })

})
