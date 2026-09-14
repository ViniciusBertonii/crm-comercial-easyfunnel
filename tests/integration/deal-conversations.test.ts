import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { loadDealConversationsWithClient } from '@/server/deal-conversations'
import { takeIdentity, adminClient } from '../helpers/supabase'

const admin = adminClient()

describe('loadDealConversationsWithClient', () => {
  it('traz as conversas do contato com as mensagens em ordem', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Conv Org ${Date.now()}`)
    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: org.id, name: 'Nina Prado' }).select('id').single()
    const { data: conversation } = await admin.from('conversations').insert({
      organization_id: org.id, contact_id: contact!.id, channel: 'email',
    }).select('id').single()
    // Divergência do brief: o teste original semeava `unread_count: 1` na criação da conversa e
    // esperava que continuasse 1 depois de inserir uma mensagem inbound. Mas
    // `messages_sync_conversation` (supabase/migrations/20260831230100_messages.sql) incrementa
    // `unread_count` no INSERT de toda mensagem inbound — com aquele seed o valor real vira 2,
    // não 1. Aqui a conversa nasce com o padrão (0) e o valor esperado reflete o trigger real:
    // 1 mensagem inbound incrementa para 1, a outbound seguinte não mexe nisso.
    await admin.from('messages').insert([
      { organization_id: org.id, conversation_id: conversation!.id, direction: 'inbound', body: 'Primeira', sent_at: '2026-09-01T10:00:00.000Z' },
    ])
    await admin.from('messages').insert([
      { organization_id: org.id, conversation_id: conversation!.id, direction: 'outbound', body: 'Segunda', sent_at: '2026-09-02T10:00:00.000Z' },
    ])

    const conversations = await loadDealConversationsWithClient(owner.client, contact!.id)

    expect(conversations).toHaveLength(1)
    expect(conversations[0].channel).toBe('email')
    expect(conversations[0].unreadCount).toBe(1)
    expect(conversations[0].messages.map((m) => m.body)).toEqual(['Primeira', 'Segunda'])
  }, 30_000)

  it('devolve lista vazia para contato de outra organização — a RLS é quem barra', async () => {
    const a = await takeIdentity()
    const orgA = await createOrganizationWithClient(a.client, `Conv A ${Date.now()}`)
    const { data: contact } = await admin
      .from('contacts').insert({ organization_id: orgA.id, name: 'Sigiloso' }).select('id').single()
    await admin.from('conversations').insert({
      organization_id: orgA.id, contact_id: contact!.id, channel: 'email',
    })

    const b = await takeIdentity()
    await createOrganizationWithClient(b.client, `Conv B ${Date.now()}`)

    expect(await loadDealConversationsWithClient(b.client, contact!.id)).toEqual([])
  }, 30_000)

  it('devolve lista vazia sem contato', async () => {
    const owner = await takeIdentity()
    expect(await loadDealConversationsWithClient(owner.client, null)).toEqual([])
  }, 15_000)
})
