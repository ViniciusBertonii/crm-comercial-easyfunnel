import { describe, it, expect } from 'vitest'
import { executeAction } from '@/server/automation-engine'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('executeAction — reassign com equipe (round-robin expandindo teamId)', () => {
  it('expande os membros da equipe e distribui em rodízio; ao repetir volta ao primeiro', async () => {
    const suffix = Date.now()
    const owner = await createConfirmedUser(`reassign-team-owner-${suffix}@teste.local`)
    const client = await signIn(`reassign-team-owner-${suffix}@teste.local`)
    const { data: org } = await client.rpc('create_organization', { org_name: 'Reassign Team', org_slug: `reassign-team-${suffix}` })
    const orgId = (org as { id: string }).id
    const ownerId = owner.id

    const u2 = await createConfirmedUser(`reassign-team-2-${suffix}@teste.local`)
    const u3 = await createConfirmedUser(`reassign-team-3-${suffix}@teste.local`)
    await admin.from('memberships').insert([
      { organization_id: orgId, user_id: u2.id, role: 'vendedor' },
      { organization_id: orgId, user_id: u3.id, role: 'vendedor' },
    ])

    const { data: team } = await client.from('teams').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    await client.from('team_members').insert([
      { team_id: team!.id, user_id: ownerId },
      { team_id: team!.id, user_id: u2.id },
      { team_id: team!.id, user_id: u3.id },
    ])
    const teamMemberIds = new Set([ownerId, u2.id, u3.id])

    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId, name: 'RR Team', trigger_type: 'lead_created', graph: { nodes: [], edges: [] },
    }).select().single()
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const ctx = {
      organizationId: orgId, automationId: automation!.id, recordType: 'lead' as const, recordId: lead!.id,
      rootEventId: crypto.randomUUID(), depth: 0,
    }
    const step = { nodeId: 'rr-team', actionType: 'reassign' as const, params: { mode: 'round_robin', teamId: team!.id } }

    const assigned: string[] = []
    for (let i = 0; i < 4; i++) {
      const result = await executeAction(admin as never, ctx, step)
      expect(result.status).toBe('success')
      const { data: after } = await client.from('leads').select('owner_id').eq('id', lead!.id).single()
      assigned.push(after!.owner_id!)
    }

    // três chamadas cobrem os três membros da equipe; a quarta reinicia o rodízio
    expect(assigned.every((id) => teamMemberIds.has(id))).toBe(true)
    expect(new Set(assigned.slice(0, 3)).size).toBe(3)
    expect(assigned[3]).toBe(assigned[0])
  }, 30_000)

  it('equipe sem membros: o nó erra com mensagem clara e não atribui ninguém', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`reassign-team-empty-${suffix}@teste.local`)
    const client = await signIn(`reassign-team-empty-${suffix}@teste.local`)
    const { data: org } = await client.rpc('create_organization', { org_name: 'Reassign Empty', org_slug: `reassign-empty-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: team } = await client.from('teams').insert({ organization_id: orgId, name: 'Sem gente' }).select().single()
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const result = await executeAction(admin as never, {
      organizationId: orgId, automationId: crypto.randomUUID(), recordType: 'lead', recordId: lead!.id,
      rootEventId: crypto.randomUUID(), depth: 0,
    }, { nodeId: 'rr-empty', actionType: 'reassign', params: { mode: 'round_robin', teamId: team!.id } })

    expect(result.status).toBe('error')
    if (result.status === 'error') expect(result.message).toMatch(/equipe/i)
    const { data: after } = await client.from('leads').select('owner_id').eq('id', lead!.id).single()
    expect(after!.owner_id).toBeNull()
  }, 30_000)
})
