import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createConversationWithClient, sendMessageWithClient } from '@/server/conversations'
import { listTimelineMessagesWithClient } from '@/server/conversation-timeline'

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
    const user = await createConfirmedUser(`tl2-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`tl2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA } = await client.rpc('create_organization', { org_name: 'TLA', org_slug: `tla-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'TLB', org_slug: `tlb-${suffix}` })
    const { data: cA } = await client.from('contacts').insert({ organization_id: (orgA as { id: string }).id, name: 'CA' }).select().single()
    const { data: cB } = await client.from('contacts').insert({ organization_id: (orgB as { id: string }).id, name: 'CB' }).select().single()
    const conv = await createConversationWithClient(client as never, (orgA as { id: string }).id, {
      subjectType: 'contact', subjectId: cA!.id, channel: 'whatsapp',
    })
    await sendMessageWithClient(client as never, conv.id, user.id, 'segredo da org A')

    const timelineB = await listTimelineMessagesWithClient(client as never, { type: 'contact', id: cB!.id })
    expect(timelineB).toEqual([])
  })
})
