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

describe('automation_add_tag / automation_remove_tag', () => {
  it('adiciona e depois remove a tag de um lead', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-tag-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tag A', org_slug: `tag-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: tag } = await client.from('tags').insert({ organization_id: orgId, name: 'Quente' }).select().single()

    const { error: addError } = await admin.rpc('automation_add_tag', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_tag_id: tag!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(addError).toBeNull()
    const { data: afterAdd } = await client.from('lead_tags').select('*').eq('lead_id', lead!.id)
    expect(afterAdd).toHaveLength(1)

    const { error: removeError } = await admin.rpc('automation_remove_tag', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_tag_id: tag!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(removeError).toBeNull()
    const { data: afterRemove } = await client.from('lead_tags').select('*').eq('lead_id', lead!.id)
    expect(afterRemove).toEqual([])
  })

  it('adicionar a mesma tag duas vezes não duplica nem falha (on conflict do nothing)', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-tag-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tag B', org_slug: `tag-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: tag } = await client.from('tags').insert({ organization_id: orgId, name: 'VIP' }).select().single()

    for (let i = 0; i < 2; i++) {
      const { error } = await admin.rpc('automation_add_tag', {
        p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'contact', p_record_id: contact!.id,
        p_tag_id: tag!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
      })
      expect(error).toBeNull()
    }
    const { data: after } = await client.from('contact_tags').select('*').eq('contact_id', contact!.id)
    expect(after).toHaveLength(1)
  })

  it('rejeita quando a tag não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-c1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-tag-c1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-tag-c2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-tag-c2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'Tag C1', org_slug: `tag-c1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'Tag C2', org_slug: `tag-c2-${suffix}` })
    const { data: lead1 } = await client1.from('leads').insert({ organization_id: (org1 as { id: string }).id, name: 'L1' }).select().single()
    const { data: tag2 } = await client2.from('tags').insert({ organization_id: (org2 as { id: string }).id, name: 'T2' }).select().single()

    const { error } = await admin.rpc('automation_add_tag', {
      p_organization_id: (org1 as { id: string }).id, p_automation_id: crypto.randomUUID(), p_record_type: 'lead',
      p_record_id: lead1!.id, p_tag_id: tag2!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })

  it('rejeita quando um usuário autenticado (não service_role) tenta chamar automation_add_tag diretamente', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-d-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-tag-d-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'Tag D', org_slug: `tag-d-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: tag } = await client.from('tags').insert({ organization_id: orgId, name: 'X' }).select().single()

    const { error } = await client.rpc('automation_add_tag', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_tag_id: tag!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })

  it('rejeita remoção quando a tag não pertence à organização informada', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-tag-e1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`rpc-tag-e1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`rpc-tag-e2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`rpc-tag-e2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'Tag E1', org_slug: `tag-e1-${suffix}` })
    const { data: org2 } = await client2.rpc('create_organization', { org_name: 'Tag E2', org_slug: `tag-e2-${suffix}` })
    const org1Id = (org1 as { id: string }).id
    const org2Id = (org2 as { id: string }).id
    const { data: lead1 } = await client1.from('leads').insert({ organization_id: org1Id, name: 'L1' }).select().single()
    const { data: tag1 } = await client1.from('tags').insert({ organization_id: org1Id, name: 'T1' }).select().single()
    const { data: tag2 } = await client2.from('tags').insert({ organization_id: org2Id, name: 'T2' }).select().single()

    // Adiciona tag1 (de org1) ao lead1 — deve funcionar
    const { error: addError } = await admin.rpc('automation_add_tag', {
      p_organization_id: org1Id, p_automation_id: crypto.randomUUID(), p_record_type: 'lead',
      p_record_id: lead1!.id, p_tag_id: tag1!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(addError).toBeNull()

    // Tenta remover tag2 (de org2) do lead1 usando org1Id — deveria ser rejeitado
    const { error } = await admin.rpc('automation_remove_tag', {
      p_organization_id: org1Id, p_automation_id: crypto.randomUUID(), p_record_type: 'lead',
      p_record_id: lead1!.id, p_tag_id: tag2!.id, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()

    // Verifica que tag1 ainda está no lead (a tentativa de remover tag2 foi rejeitada e não afetou tag1)
    const { data: remainingTags } = await admin.from('lead_tags').select('*').eq('lead_id', lead1!.id)
    expect(remainingTags).toHaveLength(1)
  })
})
