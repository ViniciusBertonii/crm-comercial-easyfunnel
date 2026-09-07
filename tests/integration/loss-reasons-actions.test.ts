import { describe, it, expect, beforeAll } from 'vitest'
import {
  createLossReasonWithClient, updateLossReasonWithClient, deleteLossReasonWithClient, listLossReasonsWithClient,
} from '@/server/loss-reasons'

import { adminClient, takeIdentity, type TestIdentity } from '../helpers/supabase'
const admin = adminClient()

describe('loss_reasons: CRUD via funções puras', () => {
  let client: TestIdentity['client']
  let orgId: string
  let pipelineId: string
  let stageId: string
  let contactId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const identity = await takeIdentity()
    client = identity.client
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'LRAct Org', org_slug: `lract-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    pipelineId = pipeline!.id
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipelineId, name: 'Perdido', position: 0, stage_type: 'lost' }).select().single()
    stageId = stage!.id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato LRAct' }).select().single()
    contactId = contact!.id
  })

  it('cria, lista, atualiza e exclui um motivo de perda', async () => {
    const reason = await createLossReasonWithClient(client as never, orgId, 'Preço')
    expect(reason.label).toBe('Preço')

    const list = await listLossReasonsWithClient(client as never, orgId)
    expect(list.some((r) => r.id === reason.id)).toBe(true)

    const updated = await updateLossReasonWithClient(client as never, reason.id, 'Preço alto')
    expect(updated.label).toBe('Preço alto')

    await deleteLossReasonWithClient(client as never, reason.id)
    const remaining = await listLossReasonsWithClient(client as never, orgId)
    expect(remaining.some((r) => r.id === reason.id)).toBe(false)
  })

  it('bloqueia excluir um motivo de perda vinculado a um negócio fechado como perdido', async () => {
    const reason = await createLossReasonWithClient(client as never, orgId, 'Preço alto demais')
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'Negócio Perdido LRAct', pipeline_id: pipelineId, stage_id: stageId,
      contact_id: contactId, loss_reason_id: reason.id,
    }).select().single()
    expect(deal).not.toBeNull()

    await expect(deleteLossReasonWithClient(client as never, reason.id)).rejects.toThrow(
      'Não é possível excluir um motivo de perda vinculado a negócios'
    )

    const stillThere = await listLossReasonsWithClient(client as never, orgId)
    expect(stillThere.some((r) => r.id === reason.id)).toBe(true)
  })
})
