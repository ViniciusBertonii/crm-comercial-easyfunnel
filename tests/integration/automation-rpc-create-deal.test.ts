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

describe('automation_create_deal', () => {
  it('cria o negócio vinculado ao contato do lead convertido', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-cd-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-cd-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CD A', org_slug: `cd-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: lead } = await client.from('leads').insert({
      organization_id: orgId, name: 'L', converted_contact_id: contact!.id,
    }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()

    const { data: deal, error } = await admin.rpc('automation_create_deal', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_lead_id: lead!.id,
      p_title: 'Negócio automático', p_pipeline_id: pipeline!.id, p_stage_id: stage!.id,
      p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).toBeNull()
    expect(deal.contact_id).toBe(contact!.id)
    expect(deal.title).toBe('Negócio automático')
  })

  it('rejeita quando o lead ainda não foi convertido', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-cd-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-cd-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CD B', org_slug: `cd-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()

    const { error } = await admin.rpc('automation_create_deal', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_lead_id: lead!.id,
      p_title: 'X', p_pipeline_id: pipeline!.id, p_stage_id: stage!.id,
      p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
    expect(error!.message).toMatch(/convertido/)
  })

  it('rejeita quando o lead não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-cd-x1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-cd-x1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-cd-x2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-cd-x2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'CD X1', org_slug: `cd-x1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'CD X2', org_slug: `cd-x2-${suffix}` })
    const org1Id = (org1 as { id: string }).id
    const org2Id = (org2 as { id: string }).id
    const { data: contact2 } = await client2.from('contacts').insert({ organization_id: org2Id, name: 'C2' }).select().single()
    const { data: lead2 } = await client2.from('leads').insert({
      organization_id: org2Id, name: 'L2', converted_contact_id: contact2!.id,
    }).select().single()
    const { data: pipeline1 } = await client1.from('pipelines').insert({ organization_id: org1Id, name: 'P1' }).select().single()
    const { data: stage1 } = await client1.from('pipeline_stages').insert({ pipeline_id: pipeline1!.id, name: 'Aberto', position: 0 }).select().single()

    const { error } = await admin.rpc('automation_create_deal', {
      p_organization_id: org1Id, p_automation_id: crypto.randomUUID(), p_lead_id: lead2!.id,
      p_title: 'invasão', p_pipeline_id: pipeline1!.id, p_stage_id: stage1!.id,
      p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })

  it('rejeita quando um usuário autenticado (não service_role) tenta chamar automation_create_deal diretamente', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-cd-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-cd-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CD C', org_slug: `cd-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: lead } = await client.from('leads').insert({
      organization_id: orgId, name: 'L', converted_contact_id: contact!.id,
    }).select().single()
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'P' }).select().single()
    const { data: stage } = await client.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0 }).select().single()

    const { error } = await client.rpc('automation_create_deal', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_lead_id: lead!.id,
      p_title: 'X', p_pipeline_id: pipeline!.id, p_stage_id: stage!.id,
      p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })
})
