import { describe, it, expect, beforeAll } from 'vitest'
import {
  createSavedViewWithClient, updateSavedViewWithClient, deleteSavedViewWithClient, listSavedViewsWithClient,
} from '@/server/saved-views'

import { takeIdentity, type TestIdentity } from '../helpers/supabase'

describe('saved_views: CRUD via server functions', () => {
  let clientA: TestIdentity['client']
  let orgAId: string
  let ownerId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const identity = await takeIdentity()
    ownerId = identity.id
    clientA = identity.client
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
