import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { findDuplicatesWithClient } from '@/server/duplicates'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('findDuplicatesWithClient', () => {
  let clientA: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`dup-a-${suffix}@teste.local`, 'senha-teste-123')
    clientA = await signIn(`dup-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Dup Org', org_slug: `dup-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientA.from('leads').insert({ organization_id: orgAId, name: 'Lead Existente', email: 'duplicado@teste.local' })
    await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Contato Existente', phone: '11988887777' })
  })

  it('encontra lead existente pelo e-mail', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { email: 'duplicado@teste.local' })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ type: 'lead', name: 'Lead Existente' })
  })

  it('encontra contato existente pelo telefone', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { phone: '11988887777' })
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ type: 'contact', name: 'Contato Existente' })
  })

  it('retorna lista vazia quando não há duplicidade', async () => {
    const results = await findDuplicatesWithClient(clientA as never, orgAId, { email: 'ninguem@teste.local' })
    expect(results).toEqual([])
  })
})
