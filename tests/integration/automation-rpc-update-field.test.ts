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

describe('automation_update_field + log_custom_field_value_activity', () => {
  it('grava o valor e gera field_changed em activity_log', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-fld-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-fld-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'FLD A', org_slug: `fld-a-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: def } = await client.from('custom_field_definitions').insert({
      organization_id: orgId, entity_type: 'lead', name: 'Orçamento', field_type: 'number',
    }).select().single()

    const { error } = await admin.rpc('automation_update_field', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_field_key: `custom:${def!.id}`, p_value: 15000, p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).toBeNull()

    const { data: value } = await client.from('custom_field_values').select('value').eq('definition_id', def!.id).eq('record_id', lead!.id).single()
    expect(value!.value).toBe(15000)

    const { data: events } = await client.from('activity_log').select('event_type, payload').eq('record_id', lead!.id).eq('event_type', 'field_changed')
    expect(events).toHaveLength(1)
    expect(events![0].payload.field_name).toBe('Orçamento')
  })

  it('atualização manual (fora de automação) também gera field_changed', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-fld-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-fld-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'FLD B', org_slug: `fld-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'C' }).select().single()
    const { data: def } = await client.from('custom_field_definitions').insert({
      organization_id: orgId, entity_type: 'contact', name: 'Segmento', field_type: 'text',
    }).select().single()

    await client.from('custom_field_values').insert({
      organization_id: orgId, definition_id: def!.id, record_id: contact!.id, value: 'Fitness',
    })

    const { data: events } = await client.from('activity_log').select('event_type').eq('record_id', contact!.id).eq('event_type', 'field_changed')
    expect(events).toHaveLength(1)
  })

  it('rejeita chave que não começa com "custom:"', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-fld-c-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-fld-c-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'FLD C', org_slug: `fld-c-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()

    const { error } = await admin.rpc('automation_update_field', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_field_key: 'owner_id', p_value: 'x', p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })

  it('rejeita quando um usuário autenticado (não service_role) tenta chamar automation_update_field diretamente', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`rpc-fld-d-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`rpc-fld-d-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'FLD D', org_slug: `fld-d-${suffix}` })
    const orgId = (org as { id: string }).id
    const { data: lead } = await client.from('leads').insert({ organization_id: orgId, name: 'L' }).select().single()
    const { data: def } = await client.from('custom_field_definitions').insert({
      organization_id: orgId, entity_type: 'lead', name: 'Campo D', field_type: 'text',
    }).select().single()

    const { error } = await client.rpc('automation_update_field', {
      p_organization_id: orgId, p_automation_id: crypto.randomUUID(), p_record_type: 'lead', p_record_id: lead!.id,
      p_field_key: `custom:${def!.id}`, p_value: 'x', p_root_event_id: crypto.randomUUID(), p_depth: 0,
    })
    expect(error).not.toBeNull()
  })
})
