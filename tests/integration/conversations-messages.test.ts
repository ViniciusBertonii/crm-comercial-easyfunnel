import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createConversationWithClient, sendMessageWithClient, logInboundMessageWithClient,
  markConversationReadWithClient,
} from '@/server/conversations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}

async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('conversas — mensagens', () => {
  it('sendMessage grava outbound e devolve a mensagem criada', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`m1-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`m1-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'M1', org_slug: `m1-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'whatsapp',
    })

    const msg = await sendMessageWithClient(client as never, conv.id, user.id, 'Bom dia!')
    expect(msg.direction).toBe('outbound')
    expect(msg.body).toBe('Bom dia!')
    expect(msg.author_id).toBe(user.id)
    expect(msg.conversation_id).toBe(conv.id)
  })

  it('logInboundMessage aceita data no passado e markConversationRead zera o contador', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`m2-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`m2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'M2', org_slug: `m2-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const conv = await createConversationWithClient(client as never, orgId, {
      subjectType: 'contact', subjectId: contact!.id, channel: 'email',
    })

    const past = '2026-08-20T13:00:00.000Z'
    const inbound = await logInboundMessageWithClient(client as never, conv.id, 'Recebi seu e-mail', past)
    expect(inbound.direction).toBe('inbound')
    expect(new Date(inbound.sent_at).toISOString()).toBe(past)

    let { data: convAfter } = await client.from('conversations').select('unread_count').eq('id', conv.id).single()
    expect(convAfter!.unread_count).toBe(1)

    await markConversationReadWithClient(client as never, conv.id)
    let { data: convRead } = await client.from('conversations').select('unread_count').eq('id', conv.id).single()
    expect(convRead!.unread_count).toBe(0)
  })

  it('um cliente da org B não consegue mandar mensagem numa conversa da org A', async () => {
    const suffix = Date.now()
    const userA = await createConfirmedUser(`m3a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`m3a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`m3b-${suffix}@teste.local`, 'senha-teste-123')
    const clientB = await signIn(`m3b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'M3A', org_slug: `m3a-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const { data: contactA } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'CA' }).select().single()
    const conv = await createConversationWithClient(clientA as never, orgAId, {
      subjectType: 'contact', subjectId: contactA!.id, channel: 'whatsapp',
    })
    const { data: orgB } = await clientB.rpc('create_organization', { org_name: 'M3B', org_slug: `m3b-${suffix}` })
    const orgBId = (orgB as { id: string }).id

    // B nem enxerga a conversa
    const { data: seen } = await clientB.from('conversations').select('*').eq('id', conv.id)
    expect(seen).toEqual([])
    // sendMessageWithClient falha porque resolveConversationOrgId já não enxerga a conversa
    // (bloqueio no lookup, mesma RLS de conversations provada acima) — não chega a exercitar
    // o trigger de posse de messages. Esse trigger é provado no teste seguinte.
    await expect(sendMessageWithClient(clientB as never, conv.id, userA.id, 'invasão')).rejects.toThrow()
  })

  it('trigger de posse de messages bloqueia insert direto com conversation_id de outra organização', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`m4a-${suffix}@teste.local`, 'senha-teste-123')
    const clientA = await signIn(`m4a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`m4b-${suffix}@teste.local`, 'senha-teste-123')
    const clientB = await signIn(`m4b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'M4A', org_slug: `m4a-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const { data: contactA } = await clientA.from('contacts').insert({ organization_id: orgAId, name: 'CA' }).select().single()
    const conv = await createConversationWithClient(clientA as never, orgAId, {
      subjectType: 'contact', subjectId: contactA!.id, channel: 'whatsapp',
    })
    const { data: orgB } = await clientB.rpc('create_organization', { org_name: 'M4B', org_slug: `m4b-${suffix}` })
    const orgBId = (orgB as { id: string }).id

    // organization_id = orgBId (a própria org do client B, então a RLS de insert de messages por
    // si só deixaria passar), mas conversation_id = conv.id (conversa da org A) — só o trigger de
    // posse pega isso.
    const { error } = await clientB.from('messages').insert({
      organization_id: orgBId,
      conversation_id: conv.id,
      direction: 'outbound',
      body: 'invasão direta',
    })
    expect(error).not.toBeNull()
  })
})
