import { describe, it, expect, beforeAll } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'
import { createDefaultPipelineWithClient } from '@/server/pipelines'

describe('RPCs SECURITY DEFINER respeitam a visibilidade por papel', () => {
  const admin = adminClient()
  let owner: Awaited<ReturnType<typeof takeIdentity>>
  let vendedor: Awaited<ReturnType<typeof takeIdentity>>
  let outro: Awaited<ReturnType<typeof takeIdentity>>
  let orgId: string

  beforeAll(async () => {
    owner = await takeIdentity()
    vendedor = await takeIdentity()
    outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `RPCVis ${Date.now()}`)
    orgId = org.id
    await admin.from('memberships').insert([
      { organization_id: orgId, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: orgId, user_id: outro.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: orgId, role: 'vendedor', scope: 'own' })
  }, 45_000)

  describe('reschedule_task', () => {
    it('aceita remarcar a própria tarefa', async () => {
      const { data: task } = await admin
        .from('tasks')
        .insert({
          organization_id: orgId, title: 'Minha reschedule', type: 'call',
          due_date: '2026-09-10', owner_id: vendedor.id,
        })
        .select()
        .single()

      const ok = await vendedor.client.rpc('reschedule_task', { p_task_id: task!.id, p_due_date: '2026-09-11' })
      expect(ok.error).toBeNull()
    })

    it('recusa remarcar tarefa alheia e não altera o registro', async () => {
      const { data: task } = await admin
        .from('tasks')
        .insert({
          organization_id: orgId, title: 'Alheia reschedule', type: 'call',
          due_date: '2026-09-10', owner_id: outro.id,
        })
        .select()
        .single()

      const negado = await vendedor.client.rpc('reschedule_task', { p_task_id: task!.id, p_due_date: '2026-09-11' })
      expect(negado.error).not.toBeNull()

      const { data: after } = await admin.from('tasks').select('due_date').eq('id', task!.id).single()
      expect(after!.due_date).toEqual('2026-09-10')
    })
  })

  describe('complete_task', () => {
    it('aceita concluir a própria tarefa', async () => {
      const { data: task } = await admin
        .from('tasks')
        .insert({
          organization_id: orgId, title: 'Minha complete', type: 'call',
          due_date: '2026-09-10', owner_id: vendedor.id,
        })
        .select()
        .single()

      const ok = await vendedor.client.rpc('complete_task', { p_task_id: task!.id })
      expect(ok.error).toBeNull()
    })

    it('recusa concluir tarefa alheia e não altera o registro', async () => {
      const { data: task } = await admin
        .from('tasks')
        .insert({
          organization_id: orgId, title: 'Alheia complete', type: 'call',
          due_date: '2026-09-10', owner_id: outro.id,
        })
        .select()
        .single()

      const negado = await vendedor.client.rpc('complete_task', { p_task_id: task!.id })
      expect(negado.error).not.toBeNull()

      const { data: after } = await admin.from('tasks').select('status').eq('id', task!.id).single()
      expect(after!.status).not.toEqual('completed')
    })
  })

  describe('convert_lead_to_contact', () => {
    it('aceita converter o próprio lead', async () => {
      const { data: lead } = await admin
        .from('leads')
        .insert({ organization_id: orgId, name: 'Lead próprio', owner_id: vendedor.id })
        .select()
        .single()

      const ok = await vendedor.client.rpc('convert_lead_to_contact', { p_lead_id: lead!.id })
      expect(ok.error).toBeNull()
    })

    it('recusa converter lead alheio e não altera o registro', async () => {
      const { data: lead } = await admin
        .from('leads')
        .insert({ organization_id: orgId, name: 'Lead alheio', owner_id: outro.id })
        .select()
        .single()

      const negado = await vendedor.client.rpc('convert_lead_to_contact', { p_lead_id: lead!.id })
      expect(negado.error).not.toBeNull()

      const { data: after } = await admin
        .from('leads')
        .select('converted_at, converted_contact_id, status')
        .eq('id', lead!.id)
        .single()
      expect(after!.converted_at).toBeNull()
      expect(after!.converted_contact_id).toBeNull()
      expect(after!.status).not.toEqual('convertido')
    })
  })

  describe('move_deal_to_stage', () => {
    let pipelineId: string
    let stageIds: string[]

    beforeAll(async () => {
      const pipeline = await createDefaultPipelineWithClient(admin, orgId, 'Pipeline RPC Vis')
      pipelineId = pipeline.id
      const { data: stages } = await admin
        .from('pipeline_stages')
        .select('id, position')
        .eq('pipeline_id', pipelineId)
        .order('position')
      stageIds = stages!.map((s) => s.id)
    }, 45_000)

    it('aceita mover o próprio negócio', async () => {
      const { data: contact } = await admin
        .from('contacts')
        .insert({ organization_id: orgId, name: 'C próprio', owner_id: vendedor.id })
        .select()
        .single()
      const { data: deal } = await admin
        .from('deals')
        .insert({
          organization_id: orgId, title: 'Negócio próprio', pipeline_id: pipelineId,
          stage_id: stageIds[0], contact_id: contact!.id, owner_id: vendedor.id,
        })
        .select()
        .single()

      const ok = await vendedor.client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: stageIds[1] })
      expect(ok.error).toBeNull()
    })

    it('recusa mover negócio alheio e não altera o registro', async () => {
      const { data: contact } = await admin
        .from('contacts')
        .insert({ organization_id: orgId, name: 'C alheio', owner_id: outro.id })
        .select()
        .single()
      const { data: deal } = await admin
        .from('deals')
        .insert({
          organization_id: orgId, title: 'Negócio alheio', pipeline_id: pipelineId,
          stage_id: stageIds[0], contact_id: contact!.id, owner_id: outro.id,
        })
        .select()
        .single()

      const negado = await vendedor.client.rpc('move_deal_to_stage', { p_deal_id: deal!.id, p_stage_id: stageIds[1] })
      expect(negado.error).not.toBeNull()

      const { data: after } = await admin.from('deals').select('stage_id').eq('id', deal!.id).single()
      expect(after!.stage_id).toEqual(stageIds[0])
    })
  })
})
