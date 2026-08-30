// tests/integration/convert-lead.test.ts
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

describe('convert_lead_to_contact', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string
  let companyAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`conv-a-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`conv-b-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`conv-a-${suffix}@teste.local`, 'senha-teste-123')
    clientB = await signIn(`conv-b-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Conv A Org', org_slug: `conv-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', { org_name: 'Conv B Org', org_slug: `conv-b-org-${suffix}` })

    const { data: company } = await clientA
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Acme Conv' })
      .select()
      .single()
    companyAId = company!.id

    const { data: lead } = await clientA
      .from('leads')
      .insert({
        organization_id: orgAId, name: 'Pedro Alves', email: 'pedro@acme.com', phone: '11999990000',
        company_id: companyAId,
      })
      .select()
      .single()
    leadAId = lead!.id
  })

  it('converte o lead em contato, copiando os campos e linkando a empresa', async () => {
    const { data: contact, error } = await clientA.rpc('convert_lead_to_contact', { p_lead_id: leadAId })
    expect(error).toBeNull()
    expect(contact.name).toBe('Pedro Alves')
    expect(contact.email).toBe('pedro@acme.com')
    expect(contact.company_id).toBe(companyAId)
    expect(contact.converted_from_lead_id).toBe(leadAId)

    const { data: lead } = await clientA.from('leads').select('converted_at, converted_contact_id, status').eq('id', leadAId).single()
    expect(lead?.converted_at).not.toBeNull()
    expect(lead?.converted_contact_id).toBe(contact.id)
    expect(lead?.status).toBe('convertido')
  })

  it('grava um evento "converted" no activity_log do lead', async () => {
    const { data } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', leadAId)
      .eq('event_type', 'converted')
    expect(data).toHaveLength(1)
  })

  it('grava um evento "converted" também no activity_log do contato criado', async () => {
    const { data: lead } = await clientA.from('leads').select('converted_contact_id').eq('id', leadAId).single()
    const contactId = lead!.converted_contact_id as string

    const { data } = await clientA
      .from('activity_log')
      .select('*')
      .eq('record_id', contactId)
      .eq('event_type', 'converted')

    expect(data).toHaveLength(1)
    expect(data![0].record_type).toBe('contact')
    expect((data![0].payload as { lead_id: string }).lead_id).toBe(leadAId)
  })

  it('usuário B não consegue converter um lead da organização A', async () => {
    const { error } = await clientB.rpc('convert_lead_to_contact', { p_lead_id: leadAId })
    expect(error).not.toBeNull()
  })

  it('converter um lead já convertido falha', async () => {
    const { error } = await clientA.rpc('convert_lead_to_contact', { p_lead_id: leadAId })
    expect(error).not.toBeNull()
  })
})
