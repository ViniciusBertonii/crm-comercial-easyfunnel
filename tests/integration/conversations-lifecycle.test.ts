import { describe, it, expect } from 'vitest'
import {
  createConversationWithClient, assignConversationWithClient, setConversationStatusWithClient,
} from '@/server/conversations'

import { adminClient, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

describe('conversas — ciclo de vida', () => {
  it('cria herdando o responsável do contato e deduplica por (contato, canal)', async () => {
    const suffix = Date.now()
    const user = await takeIdentity()
    const client = user.client
    const { data: org } = await client.rpc('create_organization', { org_name: `Life ${suffix}`, org_slug: `life-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts')
      .insert({ organization_id: orgId, name: 'Contato', owner_id: user.id }).select().single()

    const conv1 = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })
    expect(conv1.assignee_id).toBe(user.id)

    const conv2 = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })
    expect(conv2.id).toBe(conv1.id) // devolveu a existente, não criou outra

    const { count } = await client.from('conversations')
      .select('*', { count: 'exact', head: true }).eq('contact_id', contact!.id)
    expect(count).toBe(1)
  })

  it('assign e status alteram a conversa', async () => {
    const suffix = Date.now()
    const user = await takeIdentity()
    const client = user.client
    const { data: org } = await client.rpc('create_organization', { org_name: `Life2 ${suffix}`, org_slug: `life2-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'Lead' }).select().single()

    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'lead', subjectId: lead!.id, channel: 'email',
    })
    expect(conv.assignee_id).toBeNull() // lead sem owner_id

    const assigned = await assignConversationWithClient(client as never, conv.id, user.id)
    expect(assigned.assignee_id).toBe(user.id)
    const unassigned = await assignConversationWithClient(client as never, conv.id, null)
    expect(unassigned.assignee_id).toBeNull()

    const closed = await setConversationStatusWithClient(client as never, conv.id, 'closed')
    expect(closed.status).toBe('closed')
  })

  it('achado 5: numa corrida real (linha some no pré-check mas existe na hora do insert), devolve a existente em vez de erro', async () => {
    const suffix = Date.now()
    const client = (await takeIdentity()).client
    // Mesma identidade/membership: `other` só precisa emitir uma requisição concorrente
    // (insert) dentro da mesma organização — usar o mesmo client ainda é um round-trip HTTP
    // separado, que é tudo que a simulação da corrida exige.
    const other = client
    const { data: org } = await client.rpc('create_organization', { org_name: `Life4 ${suffix}`, org_slug: `life4-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts')
      .insert({ organization_id: orgId, name: 'Contato' }).select().single()

    // Simula a corrida de forma determinística: envolve o client de modo que o PRIMEIRO
    // .select() em `conversations` (o pré-check da função) devolva "nada encontrado" e, no mesmo
    // instante, uma requisição concorrente (o `other` client) insira a conversa. A função então
    // segue para o próprio insert, que perde para o índice único parcial — e o fallback
    // (refazer o findExisting) tem de devolver a linha criada pela concorrente.
    let firstSelect = true
    const racingClient = {
      from(table: string) {
        if (table !== 'conversations' || !firstSelect) return client.from(table)
        // Só o PRIMEIRO .select() em conversations (o pré-check) é interceptado; insert e o
        // findExisting do fallback caem no client real.
        return {
          select: () => {
            firstSelect = false
            const stub: Record<string, unknown> = {
              eq: () => stub,
              maybeSingle: async () => {
                await other.from('conversations').insert({
                  organization_id: orgId, contact_id: contact!.id, channel: 'whatsapp',
                })
                return { data: null, error: null }
              },
            }
            return stub
          },
        }
      },
    }

    const conv = await createConversationWithClient(racingClient as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })
    expect(conv.contact_id).toBe(contact!.id)
    expect(conv.channel).toBe('whatsapp')

    const { count } = await client.from('conversations')
      .select('*', { count: 'exact', head: true }).eq('contact_id', contact!.id)
    expect(count).toBe(1) // a corrida não gerou duplicata
  })

  it('não cria conversa com sujeito de outra organização', async () => {
    const suffix = Date.now()
    const client = (await takeIdentity()).client
    const { data: orgA } = await client.rpc('create_organization', { org_name: `L3A ${suffix}`, org_slug: `l3a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: `L3B ${suffix}`, org_slug: `l3b-${suffix}` })
    const { data: contactB } = await client.from('contacts')
      .insert({ organization_id: (orgB as { id: string }).id, name: 'CB' }).select().single()

    await expect(createConversationWithClient(client as never, (orgA as { id: string }).id, {
      subjectType: 'contact', subjectId: contactB!.id, channel: 'whatsapp',
    })).rejects.toThrow()
  })

  it('assignConversation de conversa de A a partir de B falha (isolamento por RLS)', async () => {
    const suffix = Date.now()
    // Duas identidades DISTINTAS do pool — mesmo padrão de tests/integration/rls-isolation.test.ts.
    // Usar o mesmo usuário nos dois lados não provaria isolamento nenhum (erro já cometido na
    // Fase 5 deste projeto).
    const ownerA = await takeIdentity()
    const userB = await takeIdentity()
    expect(ownerA.id).not.toBe(userB.id)

    const { data: orgA } = await ownerA.client.rpc('create_organization', { org_name: `ConvA ${suffix}`, org_slug: `conva-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    await userB.client.rpc('create_organization', { org_name: `ConvB ${suffix}`, org_slug: `convb-${suffix}` })

    const { data: contact } = await admin.from('contacts')
      .insert({ organization_id: orgAId, name: 'C', owner_id: ownerA.id }).select().single()
    const { data: conv } = await admin.from('conversations')
      .insert({ organization_id: orgAId, contact_id: contact!.id, channel: 'whatsapp' }).select().single()

    // userB não é membro da orgA — a RLS de conversations_update_org não devolve a linha, então
    // o .update().select().single() de assignConversationWithClient não encontra nada para
    // atualizar e a função lança. É ator de fora da organização agindo sobre o registro (RLS),
    // não o assignee sendo de fora — esse é o caso da spec da Fase 5 (linha 358-359).
    await expect(
      assignConversationWithClient(userB.client as never, conv!.id, userB.id),
    ).rejects.toThrow()
  }, 30_000)

  it('dedup de (lead, canal) devolve a conversa existente em vez de duplicar', async () => {
    const suffix = Date.now()
    const owner = await takeIdentity()
    const { data: org } = await owner.client.rpc('create_organization', { org_name: `ConvDedup ${suffix}`, org_slug: `convdedup-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: lead } = await admin.from('leads')
      .insert({ organization_id: orgId, name: 'L', owner_id: owner.id }).select().single()

    const first = await createConversationWithClient(owner.client as never, orgId, {
      subjectType: 'lead', subjectId: lead!.id, channel: 'whatsapp',
    })
    const second = await createConversationWithClient(owner.client as never, orgId, {
      subjectType: 'lead', subjectId: lead!.id, channel: 'whatsapp',
    })

    expect(second.id).toBe(first.id)

    const { data: all } = await admin.from('conversations')
      .select('id').eq('organization_id', orgId).eq('lead_id', lead!.id)
    expect(all!.length).toBe(1)
  }, 30_000)
})
