import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  bulkUpdateOwnerWithClient, bulkAddTagWithClient, bulkRemoveTagWithClient, bulkDeleteWithClient,
} from '@/server/bulk-actions'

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

describe('bulk actions: trocar responsável, tag, excluir', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let ownerId: string
  let leadIds: string[]
  let tagId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`bulk-a-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = user.id
    clientA = await signIn(`bulk-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Bulk Org', org_slug: `bulk-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    const { data: leads } = await clientA
      .from('leads')
      .insert([
        { organization_id: orgAId, name: 'Lead Bulk 1' },
        { organization_id: orgAId, name: 'Lead Bulk 2' },
        { organization_id: orgAId, name: 'Lead Bulk 3' },
      ])
      .select()
    leadIds = leads!.map((l) => l.id)

    const { data: tag } = await clientA.from('tags').insert({ organization_id: orgAId, name: 'Bulk Tag' }).select().single()
    tagId = tag!.id
  })

  it('atualiza o responsável de vários leads de uma vez', async () => {
    await bulkUpdateOwnerWithClient(clientA as never, 'lead', leadIds, ownerId)
    const { data } = await clientA.from('leads').select('owner_id').in('id', leadIds)
    expect(data!.every((l) => l.owner_id === ownerId)).toBe(true)
  })

  it('anexa e remove tag de vários leads de uma vez', async () => {
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    const { data: attached } = await clientA.from('lead_tags').select('*').in('lead_id', leadIds).eq('tag_id', tagId)
    expect(attached).toHaveLength(3)

    await bulkRemoveTagWithClient(clientA as never, 'lead', leadIds, tagId)
    const { data: removed } = await clientA.from('lead_tags').select('*').in('lead_id', leadIds).eq('tag_id', tagId)
    expect(removed).toEqual([])
  })

  it('adicionar a mesma tag duas vezes não duplica nem falha', async () => {
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    const { data } = await clientA.from('lead_tags').select('*').in('lead_id', leadIds).eq('tag_id', tagId)
    expect(data).toHaveLength(3)
  })

  it('exclui vários leads de uma vez, mesmo com tags anexadas', async () => {
    // Regressão: cascade delete de lead_tags não pode violar activity_log.organization_id
    // (ver supabase/migrations/20260830140900_fix_tag_activity_cascade_delete.sql).
    await bulkAddTagWithClient(clientA as never, 'lead', leadIds, tagId)
    await bulkDeleteWithClient(clientA as never, 'lead', leadIds)
    const { data } = await clientA.from('leads').select('*').in('id', leadIds)
    expect(data).toEqual([])
  })
})
