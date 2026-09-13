import { describe, it, expect } from 'vitest'
import { getNavCountersWithClient } from '@/server/nav-counters'
import { getLocalDateISO } from '@/lib/dates'
import { takeIdentity } from '../helpers/supabase'

async function seedOrg(client: Awaited<ReturnType<typeof takeIdentity>>['client'], userId: string, label: string) {
  const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const { data: org } = await client.rpc('create_organization', { org_name: `Nav ${label}`, org_slug: `nav-${suffix}` })
  const orgId = (org as { id: string }).id
  const today = getLocalDateISO()

  await client.from('leads').insert([
    { organization_id: orgId, name: 'Lead novo', status: 'novo' },
    { organization_id: orgId, name: 'Lead convertido', status: 'convertido' },
  ])
  const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
  const { data: open } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberta', position: 0, stage_type: 'open' }).select().single()
  const { data: won } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Ganho', position: 1, stage_type: 'won' }).select().single()
  const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato' }).select().single()
  await client.from('deals').insert([
    { organization_id: orgId, pipeline_id: pipeline!.id, stage_id: open!.id, title: 'Aberto 1', contact_id: contact!.id },
    { organization_id: orgId, pipeline_id: pipeline!.id, stage_id: open!.id, title: 'Aberto 2', contact_id: contact!.id },
    { organization_id: orgId, pipeline_id: pipeline!.id, stage_id: won!.id, title: 'Ganho', contact_id: contact!.id },
  ])
  await client.from('tasks').insert([
    { organization_id: orgId, title: 'Hoje', owner_id: userId, due_date: today },
    { organization_id: orgId, title: 'Sem data', owner_id: userId },
  ])
  const { data: conversation } = await client.from('conversations').insert({
    organization_id: orgId, contact_id: contact!.id, channel: 'email', assignee_id: userId,
  }).select().single()
  return { orgId, conversationId: conversation!.id }
}

describe('getNavCountersWithClient', () => {
  it('conta só a organização pedida, e o usuário da org A não enxerga a org B', async () => {
    const a = await takeIdentity()
    const b = await takeIdentity()
    const orgA = await seedOrg(a.client, a.id, 'A')
    await seedOrg(b.client, b.id, 'B')

    // mensagem recebida torna a conversa não lida (trigger existente de preview/contagem)
    await a.client.from('messages').insert({ organization_id: orgA.orgId, conversation_id: orgA.conversationId, direction: 'inbound', body: 'Oi' })

    const countersA = await getNavCountersWithClient(a.client, orgA.orgId, a.id)
    expect(countersA.openLeads).toBe(1)
    expect(countersA.openDeals).toBe(2)
    expect(countersA.tasksToday).toBe(1)
    expect(countersA.unreadConversations).toBeGreaterThanOrEqual(1)

    // B pedindo os números da org A: RLS devolve zero em tudo
    const leak = await getNavCountersWithClient(b.client, orgA.orgId, b.id)
    expect(leak).toEqual({ openLeads: 0, openDeals: 0, unreadConversations: 0, tasksToday: 0 })
  })
})
