import { describe, it, expect, beforeAll } from 'vitest'
import { createActivityWithClient } from '@/server/activities'

import { takeIdentity, type TestIdentity } from '../helpers/supabase'

describe('activities: criação via função pura', () => {
  let client: TestIdentity['client']
  let orgId: string
  let contactId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const identity = await takeIdentity()
    client = identity.client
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
