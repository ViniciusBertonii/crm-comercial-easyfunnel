import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createActivityWithClient } from '@/server/activities'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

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
