import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { executeAction } from '@/server/automation-engine'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return client
}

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
