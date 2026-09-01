import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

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

describe('messages — triggers de sincronização e posse', () => {
  it('inbound incrementa unread, outbound não, e atualiza last_message_*', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`msg-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`msg-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Msg A', org_slug: `msg-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato' }).select().single()
    const { data: conv } = await client.from('conversations').insert({
      organization_id: orgId, contact_id: contact!.id, channel: 'whatsapp',
    }).select().single()

    await client.from('messages').insert({
      organization_id: orgId, conversation_id: conv!.id, direction: 'inbound', body: 'Oi, recebi a proposta',
    })
    const { data: afterInbound } = await client.from('conversations').select('*').eq('id', conv!.id).single()
    expect(afterInbound!.unread_count).toBe(1)
    expect(afterInbound!.last_message_preview).toBe('Oi, recebi a proposta')
    expect(afterInbound!.last_message_at).toBeTruthy()

    await client.from('messages').insert({
      organization_id: orgId, conversation_id: conv!.id, direction: 'outbound', body: 'Perfeito, qualquer dúvida me chama',
    })
    const { data: afterOutbound } = await client.from('conversations').select('*').eq('id', conv!.id).single()
    expect(afterOutbound!.unread_count).toBe(1) // não subiu
    expect(afterOutbound!.last_message_preview).toBe('Perfeito, qualquer dúvida me chama')
  })

  it('achado 1: mensagem inbound com data no passado não sobrescreve o preview mais recente', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`msg-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`msg-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Msg B', org_slug: `msg-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato' }).select().single()
    const { data: conv } = await client.from('conversations').insert({
      organization_id: orgId, contact_id: contact!.id, channel: 'whatsapp',
    }).select().single()

    const now = new Date().toISOString()
    await client.from('messages').insert({
      organization_id: orgId, conversation_id: conv!.id, direction: 'inbound', body: 'Mensagem recente', sent_at: now,
    })
    const { data: afterRecent } = await client.from('conversations').select('*').eq('id', conv!.id).single()
    expect(afterRecent!.last_message_preview).toBe('Mensagem recente')
    expect(new Date(afterRecent!.last_message_at!).toISOString()).toBe(now)

    // Registra uma segunda mensagem inbound, mas com sent_at 3 dias no passado (ex.: logInboundMessageWithClient
    // "registrar mensagem recebida" com data retroativa). Nem last_message_preview nem last_message_at devem mudar,
    // já que essa mensagem não é a mais recente por sent_at.
    const past = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    await client.from('messages').insert({
      organization_id: orgId, conversation_id: conv!.id, direction: 'inbound', body: 'Mensagem antiga', sent_at: past,
    })
    const { data: afterPast } = await client.from('conversations').select('*').eq('id', conv!.id).single()
    expect(afterPast!.last_message_preview).toBe('Mensagem recente')
    expect(new Date(afterPast!.last_message_at!).toISOString()).toBe(now)
  })

  it('não aceita message com organization_id diferente do da conversa', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`msg-x-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`msg-x-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await client.rpc('create_organization', { org_name: 'MX A', org_slug: `mx-a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'MX B', org_slug: `mx-b-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const orgBId = (orgB as { id: string }).id
    const { data: contactA } = await client.from('contacts').insert({ organization_id: orgAId, name: 'CA' }).select().single()
    const { data: convA } = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    }).select().single()

    const { error } = await client.from('messages').insert({
      organization_id: orgBId, conversation_id: convA!.id, direction: 'outbound', body: 'x',
    })
    expect(error).not.toBeNull()
  })
})
