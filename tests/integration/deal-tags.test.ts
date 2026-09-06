// tests/integration/deal-tags.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('deal_tags: anexar/remover e isolamento entre organizações', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let dealAId: string
  let tagAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`dt-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`dt-a-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'DealTag A Org', org_slug: `dealtag-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientA.rpc('create_organization', {
      org_name: 'DealTag B Org', org_slug: `dealtag-b-org-${suffix}`,
    })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: pipeline } = await clientA.from('pipelines').insert({ organization_id: orgAId, name: 'Vendas' }).select().single()
    const { data: stage } = await clientA
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: contact } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato DT' }).select().single()
    const { data: deal } = await clientA
      .from('deals')
      .insert({ organization_id: orgAId, title: 'Negócio DT', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id })
      .select()
      .single()
    dealAId = deal!.id

    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'VIP' }).select().single()
    tagAId = tag!.id
  })

  it('anexa e remove uma tag da mesma organização', async () => {
    const { error: errAttach } = await clientA.from('deal_tags').insert({ deal_id: dealAId, tag_id: tagAId })
    expect(errAttach).toBeNull()

    const { data } = await clientA.from('deal_tags').select('*').eq('deal_id', dealAId)
    expect(data).toHaveLength(1)

    const { error: errDetach } = await clientA.from('deal_tags').delete().eq('deal_id', dealAId).eq('tag_id', tagAId)
    expect(errDetach).toBeNull()
  })

  it('não permite anexar uma tag de uma organização a um negócio de outra', async () => {
    const { data: tagB } = await clientA.from('tags').insert({ organization_id: orgBId, name: 'Tag B' }).select().single()
    const { error } = await clientA.from('deal_tags').insert({ deal_id: dealAId, tag_id: tagB!.id })
    expect(error).not.toBeNull()
    const { data } = await clientA.from('deal_tags').select('*').eq('deal_id', dealAId).eq('tag_id', tagB!.id)
    expect(data).toEqual([])
  })
})
