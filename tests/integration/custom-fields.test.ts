// tests/integration/custom-fields.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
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

describe('custom fields: validação de tipo e isolamento', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let orgBId: string
  let leadAId: string
  let numberDefId: string
  let selectDefId: string
  let orgBDefId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`cf-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`cf-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`cf-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`cf-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'CF A Org', org_slug: `cf-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    const { data: orgB, error: errB } = await clientB.rpc('create_organization', { org_name: 'CF B Org', org_slug: `cf-b-org-${suffix}` })
    if (errB) throw errB
    orgBId = (orgB as { id: string }).id

    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead CF' }).select().single()
    leadAId = lead!.id

    const { data: numberDef, error: errNumberDef } = await clientA
      .from('custom_field_definitions')
      .insert({ organization_id: orgAId, entity_type: 'lead', name: 'Faturamento anual', field_type: 'number' })
      .select()
      .single()
    if (errNumberDef) throw errNumberDef
    numberDefId = numberDef.id

    const { data: selectDef, error: errSelectDef } = await clientA
      .from('custom_field_definitions')
      .insert({
        organization_id: orgAId, entity_type: 'lead', name: 'Porte', field_type: 'select',
        options: [{ value: 'pequeno', label: 'Pequeno' }, { value: 'grande', label: 'Grande' }],
      })
      .select()
      .single()
    if (errSelectDef) throw errSelectDef
    selectDefId = selectDef.id

    const { data: orgBDef, error: errOrgBDef } = await clientB
      .from('custom_field_definitions')
      .insert({ organization_id: orgBId, entity_type: 'lead', name: 'Porte B', field_type: 'text' })
      .select()
      .single()
    if (errOrgBDef) throw errOrgBDef
    orgBDefId = orgBDef.id
  })

  it('aceita um valor number para campo do tipo number', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: numberDefId, record_id: leadAId, value: 50000 })
    expect(error).toBeNull()
  })

  it('rejeita um valor string para campo do tipo number', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: numberDefId, record_id: leadAId, value: 'não é número' })
    expect(error).not.toBeNull()
  })

  it('aceita um valor dentro das opções para campo select', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: selectDefId, record_id: leadAId, value: 'grande' })
    expect(error).toBeNull()
  })

  it('rejeita um valor fora das opções para campo select', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: selectDefId, record_id: leadAId, value: 'gigante' })
    expect(error).not.toBeNull()
  })

  it('usuário B não vê definições de custom field da organização A', async () => {
    const { data } = await clientB.from('custom_field_definitions').select('*').eq('id', numberDefId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue excluir a definição de custom field da organização A', async () => {
    await clientB.from('custom_field_definitions').delete().eq('id', numberDefId)
    const { data } = await clientA.from('custom_field_definitions').select('*').eq('id', numberDefId)
    expect(data).toHaveLength(1)
  })

  it('usuário A não consegue inserir valor customizado apontando para definição da organização B', async () => {
    const { error } = await clientA
      .from('custom_field_values')
      .insert({ organization_id: orgAId, definition_id: orgBDefId, record_id: leadAId, value: 'teste' })
    expect(error).not.toBeNull()
  })
})
