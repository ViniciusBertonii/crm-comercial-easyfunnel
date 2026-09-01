import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createConversationWithClient, assignConversationWithClient, setConversationStatusWithClient,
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

describe('conversas — ciclo de vida', () => {
  it('cria herdando o responsável do contato e deduplica por (contato, canal)', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`life-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`life-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Life', org_slug: `life-${suffix}` })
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
    const user = await createConfirmedUser(`life2-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`life2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Life2', org_slug: `life2-${suffix}` })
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

  it('não cria conversa com sujeito de outra organização', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`life3-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`life3-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await client.rpc('create_organization', { org_name: 'L3A', org_slug: `l3a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'L3B', org_slug: `l3b-${suffix}` })
    const { data: contactB } = await client.from('contacts')
      .insert({ organization_id: (orgB as { id: string }).id, name: 'CB' }).select().single()

    await expect(createConversationWithClient(client as never, (orgA as { id: string }).id, {
      subjectType: 'contact', subjectId: contactB!.id, channel: 'whatsapp',
    })).rejects.toThrow()
  })
})
