import { describe, it, expect } from 'vitest'
import { createConversationWithClient, sendMessageWithClient } from '@/server/conversations'
import { listTimelineMessagesWithClient } from '@/server/conversation-timeline'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('timeline mescla mensagens da conversa', () => {
  it('mensagem de um contato aparece na timeline do contato e do negócio ligado a ele', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`tl-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tl-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'TL', org_slug: `tl-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato TL' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, pipeline_id: pipeline!.id, stage_id: stage!.id, title: 'Negócio TL', contact_id: contact!.id,
    }).select().single()

    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })
    await sendMessageWithClient(client as never, conv.id, user.id, 'Mensagem de teste da timeline')

    const contactTimeline = await listTimelineMessagesWithClient(client as never, { type: 'contact', id: contact!.id })
    expect(contactTimeline.map((m) => m.body)).toContain('Mensagem de teste da timeline')

    const dealTimeline = await listTimelineMessagesWithClient(client as never, { type: 'deal', id: deal!.id })
    expect(dealTimeline.map((m) => m.body)).toContain('Mensagem de teste da timeline')
  })

  it('não vaza mensagem para contato de outra organização', async () => {
    const suffix = Date.now()
    // Dois usuários reais distintos, cada um dono da própria organização (não o mesmo client
    // criando as duas orgs) — só assim o `[]` esperado prova isolamento de verdade: clientB não é
    // membro de orgA, então a RLS por si só já bloqueia qualquer linha de orgA para ele. Com um
    // único client dono das duas orgs, a RLS autorizaria a leitura de ambas e o teste passaria
    // mesmo com RLS quebrada, só por causa do filtro `contact_id = cB.id` não bater com nada.
    const userA = await createConfirmedUser(`tl2a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`tl2a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`tl2b-${suffix}@teste.local`, 'senha-teste-123')
    const clientB = await signIn(`tl2b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'TLA', org_slug: `tla-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const { data: cA } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'CA' }).select().single()
    const conv = await createConversationWithClient(clientA as never, orgAId, {
      subjectType: 'contact', subjectId: cA!.id, channel: 'whatsapp',
    })
    await sendMessageWithClient(clientA as never, conv.id, userA.id, 'segredo da org A')

    const { data: orgB } = await clientB.rpc('create_organization', { org_name: 'TLB', org_slug: `tlb-${suffix}` })
    const orgBId = (orgB as { id: string }).id
    const { data: cB } = await clientB.from('contacts').insert({ organization_id: orgBId, name: 'CB' }).select().single()

    const timelineB = await listTimelineMessagesWithClient(clientB as never, { type: 'contact', id: cB!.id })
    expect(timelineB).toEqual([])
  })

  it('negócio sem contato vinculado devolve timeline vazia', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tl3-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tl3-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'TL3', org_slug: `tl3-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' }).select().single()
    // `deals` exige contact_id OU company_id (constraint deals_contact_or_company_required) — o
    // negócio "sem contato" precisa de uma company no lugar para o insert ser válido.
    const { data: company } = await client.from('companies').insert({ organization_id: orgId, name: 'Empresa TL3' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, pipeline_id: pipeline!.id, stage_id: stage!.id, title: 'Negócio sem contato',
      contact_id: null, company_id: company!.id,
    }).select().single()

    const dealTimeline = await listTimelineMessagesWithClient(client as never, { type: 'deal', id: deal!.id })
    expect(dealTimeline).toEqual([])
  })
})
