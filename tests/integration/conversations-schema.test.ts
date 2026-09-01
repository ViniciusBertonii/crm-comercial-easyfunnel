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

describe('conversations — schema e triggers', () => {
  it('exige exatamente um sujeito, deduplica por (sujeito, canal) e valida posse cross-org', async () => {
    const suffix = Date.now()
    await createConfirmedUser(`conv-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`conv-a-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA } = await client.rpc('create_organization', { org_name: 'Conv A', org_slug: `conv-a-${suffix}` })
    const { data: orgB } = await client.rpc('create_organization', { org_name: 'Conv B', org_slug: `conv-b-${suffix}` })
    const orgAId = (orgA as { id: string }).id
    const orgBId = (orgB as { id: string }).id

    const { data: contactA } = await client.from('contacts').insert({ organization_id: orgAId, name: 'Contato A' }).select().single()
    const { data: contactB } = await client.from('contacts').insert({ organization_id: orgBId, name: 'Contato B' }).select().single()

    // sujeito duplo → CHECK falha
    const dupSubject = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, lead_id: contactB!.id, channel: 'whatsapp',
    })
    expect(dupSubject.error).not.toBeNull()

    // nenhum sujeito → CHECK falha
    const noSubject = await client.from('conversations').insert({ organization_id: orgAId, channel: 'whatsapp' })
    expect(noSubject.error).not.toBeNull()

    // conversa válida
    const ok1 = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    }).select().single()
    expect(ok1.error).toBeNull()

    // segunda conversa mesmo (contato, canal) → índice único parcial falha
    const dup = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'whatsapp',
    })
    expect(dup.error).not.toBeNull()

    // outro canal, mesmo contato → ok
    const okEmail = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactA!.id, channel: 'email',
    }).select().single()
    expect(okEmail.error).toBeNull()

    // trigger de posse: organization_id de A com contact_id de B → falha
    const xorg = await client.from('conversations').insert({
      organization_id: orgAId, contact_id: contactB!.id, channel: 'whatsapp',
    })
    expect(xorg.error).not.toBeNull()
  })
})
