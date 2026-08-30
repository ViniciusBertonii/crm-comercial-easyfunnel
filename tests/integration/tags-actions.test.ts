import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createTagWithClient, attachTagWithClient, detachTagWithClient } from '@/server/tags'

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

describe('tags: criar, anexar e remover', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let leadAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`tagact-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`tagact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'TagAct Org', org_slug: `tagact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
    const { data: lead } = await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead TagAct' }).select().single()
    leadAId = lead!.id
  })

  it('cria uma tag', async () => {
    const tag = await createTagWithClient(clientA as never, orgAId, 'Prioridade', '#b45309')
    expect(tag.name).toBe('Prioridade')
  })

  it('anexa e remove uma tag de um lead', async () => {
    const tag = await createTagWithClient(clientA as never, orgAId, 'Follow-up', '#12867c')
    await attachTagWithClient(clientA as never, 'lead', leadAId, tag.id)

    const { data: attached } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag.id)
    expect(attached).toHaveLength(1)

    await detachTagWithClient(clientA as never, 'lead', leadAId, tag.id)
    const { data: detached } = await clientA.from('lead_tags').select('*').eq('lead_id', leadAId).eq('tag_id', tag.id)
    expect(detached).toEqual([])
  })
})
