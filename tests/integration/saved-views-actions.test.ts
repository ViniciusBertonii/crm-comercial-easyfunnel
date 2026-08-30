import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createSavedViewWithClient, updateSavedViewWithClient, deleteSavedViewWithClient, listSavedViewsWithClient,
} from '@/server/saved-views'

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

describe('saved_views: CRUD via server functions', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string
  let ownerId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`viewact-a-${suffix}@teste.local`, 'senha-teste-123')
    ownerId = user.id
    clientA = await signIn(`viewact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'ViewAct Org', org_slug: `viewact-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id
  })

  it('cria, atualiza, lista e exclui uma view salva', async () => {
    const view = await createSavedViewWithClient(clientA as never, orgAId, ownerId, 'lead', 'Meus leads quentes', {
      filters: { combinator: 'and', conditions: [] }, columns: { visible: [], order: [], widths: {} }, sort: { field: 'created_at', direction: 'desc' },
    })
    expect(view.name).toBe('Meus leads quentes')

    const updated = await updateSavedViewWithClient(clientA as never, view.id, { name: 'Renomeada' })
    expect(updated.name).toBe('Renomeada')

    const list = await listSavedViewsWithClient(clientA as never, ownerId, 'lead')
    expect(list.find((v) => v.id === view.id)).toBeTruthy()

    await deleteSavedViewWithClient(clientA as never, view.id)
    const listAfter = await listSavedViewsWithClient(clientA as never, ownerId, 'lead')
    expect(listAfter.find((v) => v.id === view.id)).toBeUndefined()
  })
})
