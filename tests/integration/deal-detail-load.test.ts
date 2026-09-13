import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { loadDealDetailWithClient } from '@/server/deal-detail'
import { takeIdentity, adminClient } from '../helpers/supabase'

const admin = adminClient()

async function seedDeal(organizationId: string, ownerId: string) {
  const { data: pipeline } = await admin
    .from('pipelines').insert({ organization_id: organizationId, name: 'Funil' }).select('id').single()
  const { data: stage } = await admin
    .from('pipeline_stages')
    .insert({ pipeline_id: pipeline!.id, name: 'Proposta', position: 1, stage_type: 'open', probability: 50 })
    .select('id').single()
  const { data: contact } = await admin
    .from('contacts').insert({ organization_id: organizationId, name: 'Iara Souza' }).select('id').single()
  const { data: deal } = await admin.from('deals').insert({
    organization_id: organizationId, title: 'Contrato anual', pipeline_id: pipeline!.id,
    stage_id: stage!.id, contact_id: contact!.id, value: 7000, owner_id: ownerId,
  }).select('id').single()
  await admin.from('tasks').insert({
    organization_id: organizationId, title: 'Enviar contrato', deal_id: deal!.id,
    due_date: '2030-03-03', status: 'pending',
  })
  return { dealId: deal!.id, pipelineId: pipeline!.id, stageId: stage!.id, contactId: contact!.id }
}

describe('loadDealDetailWithClient', () => {
  it('devolve negócio, etapa, cliente, tarefas abertas e a linha do tempo', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Detalhe Org ${Date.now()}`)
    const { dealId, contactId } = await seedDeal(org.id, owner.id)

    const detail = await loadDealDetailWithClient(owner.client, dealId)

    expect(detail).not.toBeNull()
    expect(detail!.deal.title).toBe('Contrato anual')
    expect(detail!.deal.stage_name).toBe('Proposta')
    expect(detail!.deal.contact?.id).toBe(contactId)
    expect(detail!.organizationId).toBe(org.id)
    expect(detail!.openTasks.map((t) => t.title)).toEqual(['Enviar contrato'])
    expect(Array.isArray(detail!.timelineMessages)).toBe(true)
  }, 30_000)

  it('devolve null para negócio de outra organização — a RLS é quem barra', async () => {
    const a = await takeIdentity()
    const orgA = await createOrganizationWithClient(a.client, `Detalhe A ${Date.now()}`)
    const { dealId } = await seedDeal(orgA.id, a.id)

    const b = await takeIdentity()
    await createOrganizationWithClient(b.client, `Detalhe B ${Date.now()}`)

    expect(await loadDealDetailWithClient(b.client, dealId)).toBeNull()
  }, 30_000)
})
