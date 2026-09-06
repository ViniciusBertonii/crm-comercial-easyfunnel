import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'
import { createDefaultPipelineWithClient } from '@/server/pipelines'

describe('RPCs SECURITY DEFINER respeitam a visibilidade por papel', () => {
  it('recusam um registro fora do escopo do chamador e aceitam um dentro', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `RPCVis ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: org.id, user_id: outro.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    // --- reschedule_task / complete_task
    const { data: tasks } = await admin
      .from('tasks')
      .insert([
        { organization_id: org.id, title: 'Minha', type: 'call', due_date: '2026-09-10', owner_id: vendedor.id },
        { organization_id: org.id, title: 'Alheia', type: 'call', due_date: '2026-09-10', owner_id: outro.id },
      ])
      .select()

    const minha = tasks!.find((t) => t.title === 'Minha')!
    const alheia = tasks!.find((t) => t.title === 'Alheia')!

    const ok = await vendedor.client.rpc('reschedule_task', { p_task_id: minha.id, p_due_date: '2026-09-11' })
    expect(ok.error).toBeNull()

    const negado = await vendedor.client.rpc('reschedule_task', { p_task_id: alheia.id, p_due_date: '2026-09-11' })
    expect(negado.error).not.toBeNull()

    const negadoComplete = await vendedor.client.rpc('complete_task', { p_task_id: alheia.id })
    expect(negadoComplete.error).not.toBeNull()

    // A tarefa alheia continua intocada.
    const { data: after } = await admin.from('tasks').select('due_date, status').eq('id', alheia.id).single()
    expect(after!.due_date).toEqual('2026-09-10')
    expect(after!.status).not.toEqual('completed')

    // --- convert_lead_to_contact
    const { data: lead } = await admin
      .from('leads')
      .insert({ organization_id: org.id, name: 'Lead alheio', owner_id: outro.id })
      .select()
      .single()
    const negadoConvert = await vendedor.client.rpc('convert_lead_to_contact', { p_lead_id: lead!.id })
    expect(negadoConvert.error).not.toBeNull()

    // --- move_deal_to_stage
    const pipeline = await createDefaultPipelineWithClient(admin, org.id, 'Pipeline Padrão')
    const { data: stages } = await admin
      .from('pipeline_stages')
      .select('id, position')
      .eq('pipeline_id', pipeline.id)
      .order('position')
    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'C', owner_id: outro.id })
      .select()
      .single()
    const { data: deal } = await admin
      .from('deals')
      .insert({
        organization_id: org.id, title: 'Negócio alheio', pipeline_id: pipeline.id,
        stage_id: stages![0].id, contact_id: contact!.id, owner_id: outro.id,
      })
      .select()
      .single()

    const negadoMove = await vendedor.client.rpc('move_deal_to_stage', {
      p_deal_id: deal!.id,
      p_stage_id: stages![1].id,
    })
    expect(negadoMove.error).not.toBeNull()
  }, 45_000)
})
