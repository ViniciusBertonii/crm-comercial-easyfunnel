import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createActivityWithClient } from '@/server/activities'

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

describe('activities: criação via função pura', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let contactId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`actact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`actact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'ActAct Org', org_slug: `actact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato ActAct' }).select().single()
    contactId = contact!.id
  })

  it('cria uma atividade solta vinculada a um contato', async () => {
    const activity = await createActivityWithClient(client as never, orgId, {
      type: 'meeting', contact_id: contactId, result: 'Reunião produtiva', observations: 'Enviar proposta',
    })
    expect(activity.type).toBe('meeting')
    expect(activity.contact_id).toBe(contactId)
    expect(activity.occurred_at).not.toBeNull()
  })
})
