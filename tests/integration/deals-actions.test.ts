import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createDealWithClient, updateDealWithClient, deleteDealWithClient } from '@/server/deals'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('deals: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let pipelineId: string
  let stageId: string
  let contactId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`dealact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`dealact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'DealAct Org', org_slug: `dealact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    pipelineId = pipeline!.id
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipelineId, name: 'Novo Lead', position: 0 }).select().single()
    stageId = stage!.id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato DealAct' }).select().single()
    contactId = contact!.id
  })

  it('rejeita criar um negócio sem contato e sem empresa', async () => {
    await expect(
      createDealWithClient(client as never, orgId, { title: 'Sem vínculo', pipeline_id: pipelineId, stage_id: stageId })
    ).rejects.toThrow('Informe pelo menos um contato ou empresa.')
  })

  it('cria, atualiza e exclui um negócio', async () => {
    const deal = await createDealWithClient(client as never, orgId, {
      title: 'Negócio DealAct', pipeline_id: pipelineId, stage_id: stageId, contact_id: contactId,
    })
    expect(deal.title).toBe('Negócio DealAct')

    const updated = await updateDealWithClient(client as never, deal.id, { title: 'Negócio Editado', value: 1500 })
    expect(updated.title).toBe('Negócio Editado')
    expect(updated.value).toBe(1500)

    await deleteDealWithClient(client as never, deal.id)
    const { data } = await client.from('deals').select('*').eq('id', deal.id)
    expect(data).toEqual([])
  })

  it('updateDealWithClient ignora stage_id/pipeline_id mesmo se o tipo TS for contornado', async () => {
    const { data: otherPipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Outro Pipeline' }).select().single()
    const { data: otherStage } = await client
      .from('pipeline_stages').insert({ pipeline_id: otherPipeline!.id, name: 'Outra Etapa', position: 0 }).select().single()

    const deal = await createDealWithClient(client as never, orgId, {
      title: 'Negócio Protegido', pipeline_id: pipelineId, stage_id: stageId, contact_id: contactId,
    })

    // O tipo DealUpdateInput não permite stage_id/pipeline_id — este `as never` simula um
    // chamador que contorna o TypeScript (ex.: JS puro chamando a Server Action) para provar
    // que a proteção é em runtime, não só em tipo.
    await updateDealWithClient(client as never, deal.id, {
      title: 'Negócio Protegido Editado',
      stage_id: otherStage!.id,
      pipeline_id: otherPipeline!.id,
    } as never)

    const { data: reloaded } = await client.from('deals').select('*').eq('id', deal.id).single()
    expect(reloaded!.title).toBe('Negócio Protegido Editado')
    expect(reloaded!.stage_id).toBe(stageId)
    expect(reloaded!.pipeline_id).toBe(pipelineId)

    await deleteDealWithClient(client as never, deal.id)
  })
})
