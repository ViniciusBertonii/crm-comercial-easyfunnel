import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'

import { adminClient, takeIdentity } from '../helpers/supabase'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const admin = adminClient()

describe('automation_reassign', () => {
  it('modo fixed atribui o usuário informado', async () => {
    const suffix = Date.now()
    const identity = await takeIdentity()
    const client = identity.client
    const { data: org } = await client.rpc('create_organization', { org_name: `Reassign A ${suffix}`, org_slug: `reassign-a-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    const { error } = await admin.rpc('automation_reassign', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_node_id: 'n1',
      p_record_type: 'deal', p_record_id: deal!.id, p_mode: 'fixed', p_user_id: identity.id,
    })
    expect(error).toBeNull()
    const { data: after } = await client.from('deals').select('owner_id').eq('id', deal!.id).single()
    expect(after!.owner_id).toBe(identity.id)
  })

  it('modo round_robin distribui em ordem e cicla de volta ao início', async () => {
    const suffix = Date.now()
    const i1 = await takeIdentity()
    const client = i1.client
    const { data: org } = await client.rpc('create_organization', { org_name: `RR Org ${suffix}`, org_slug: `rr-${suffix}` })
    const orgId = (org as { id: string }).id
    const u2 = await takeIdentity()
    const u3 = await takeIdentity()
    const members = [i1.id, u2.id, u3.id]
    // A checagem de membership do achado I1 exige que todo alvo de atribuição pertença à
    // organização — u2/u3 só existem como usuários, não como membros, então precisam ser
    // adicionados diretamente (bypassando o fluxo de convite, irrelevante para este teste).
    await admin.from('memberships').insert([
      { organization_id: orgId, user_id: u2.id, role: 'vendedor' },
      { organization_id: orgId, user_id: u3.id, role: 'vendedor' },
    ])

    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    // Create a real automations row to satisfy FK constraint on automation_round_robin_state
    const { data: automation } = await client.from('automations').insert({
      organization_id: orgId,
      name: 'RR Test',
      trigger_type: 'lead_created',
      graph: { nodes: [], edges: [] }
    }).select().single()
    const automationId = automation!.id

    const assigned: string[] = []
    for (let i = 0; i < 4; i++) {
      const { error } = await admin.rpc('automation_reassign', {
        p_organization_id: orgId, p_automation_id: automationId, p_node_id: 'rr1',
        p_record_type: 'lead', p_record_id: lead!.id, p_mode: 'round_robin', p_member_ids: members,
      })
      expect(error).toBeNull()
      const { data: after } = await client.from('leads').select('owner_id').eq('id', lead!.id).single()
      assigned.push(after!.owner_id!)
    }
    expect(assigned).toEqual([i1.id, u2.id, u3.id, i1.id])
  })

  it('rejeita quando o registro não pertence à organização informada', async () => {
    const suffix = Date.now()
    const c1 = await takeIdentity()
    const client1 = c1.client
    const c2 = await takeIdentity()
    const client2 = c2.client
    const { data: org1 } = await client1.rpc('create_organization', { org_name: `C1 ${suffix}`, org_slug: `reassign-c1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: `C2 ${suffix}`, org_slug: `reassign-c2-${suffix}` })
    const { data: lead1 } = await client1.from('leads').insert({ organization_id: (org1 as { id: string }).id, name: 'L1' }).select().single()

    const { error } = await admin.rpc('automation_reassign', {
      p_organization_id: (org2 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_node_id: 'n1',
      p_record_type: 'lead', p_record_id: lead1!.id, p_mode: 'fixed', p_user_id: crypto.randomUUID(),
    })
    expect(error).not.toBeNull()
  })

  it('rejeita quando um usuário autenticado (não service_role) tenta chamar a RPC diretamente', async () => {
    const suffix = Date.now()
    const identity = await takeIdentity()
    const client = identity.client
    const { data: org } = await client.rpc('create_organization', { org_name: `Reassign D ${suffix}`, org_slug: `reassign-d-${suffix}` })
    const orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: deal } = await client.from('deals').insert({
      organization_id: orgId, title: 'D', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id,
    }).select().single()

    // Usuário autenticado NÃO pode chamar automation_reassign — apenas service_role (admin/tick)
    const { error } = await client.rpc('automation_reassign', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_node_id: 'n1',
      p_record_type: 'deal', p_record_id: deal!.id, p_mode: 'fixed', p_user_id: identity.id,
    })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/permission denied|privilege/)
  })

  it('rejeita chamada de um client completamente anônimo (sem login, só a chave anon)', async () => {
    const anonClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    const { error } = await anonClient.rpc('automation_reassign', {
      p_organization_id: crypto.randomUUID(), p_automation_id: crypto.randomUUID(), p_node_id: 'a1',
      p_record_type: 'lead', p_record_id: crypto.randomUUID(), p_mode: 'fixed', p_user_id: crypto.randomUUID(),
    })
    expect(error).not.toBeNull()
    expect(error?.message).toMatch(/permission denied|privilege/)
  })

  it('rejeita quando o usuário alvo não é membro da organização', async () => {
    const suffix = Date.now()
    const outsider = await takeIdentity()
    const outsiderClient = outsider.client
    const { data: outsiderOrg } = await outsiderClient.rpc('create_organization', { org_name: `Outsider Org ${suffix}`, org_slug: `outsider-${suffix}` })
    const outsiderUserId = outsider.id

    const owner = await takeIdentity()
    const client = owner.client
    const { data: org } = await client.rpc('create_organization', { org_name: `Reassign Membership ${suffix}`, org_slug: `reassign-mem-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const { error } = await admin.rpc('automation_reassign', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_node_id: 'a1',
      p_record_type: 'lead', p_record_id: lead!.id, p_mode: 'fixed', p_user_id: outsiderUserId,
    })
    expect(error).not.toBeNull()
    expect(error!.message).toMatch(/membro/)
    void outsiderOrg
  })
})
