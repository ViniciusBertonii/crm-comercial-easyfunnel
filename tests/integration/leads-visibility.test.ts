// tests/integration/leads-visibility.test.ts
import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'

describe('visibilidade de leads por papel', () => {
  it('vendedor com scope=own vê só os próprios leads', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const outro = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `Leads ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: org.id, user_id: outro.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    await admin.from('leads').insert([
      { organization_id: org.id, name: 'Meu lead', owner_id: vendedor.id },
      { organization_id: org.id, name: 'Lead alheio', owner_id: outro.id },
    ])

    const { data } = await vendedor.client.from('leads').select('name').eq('organization_id', org.id)
    expect(data).toEqual([{ name: 'Meu lead' }])
  }, 30_000)

  it('mantém o isolamento cross-org intacto', async () => {
    const admin = adminClient()
    const ownerA = await takeIdentity()
    const ownerB = await takeIdentity()

    const orgA = await createOrganizationWithClient(ownerA.client, `LeadsA ${Date.now()}`)
    const orgB = await createOrganizationWithClient(ownerB.client, `LeadsB ${Date.now()}`)

    await admin.from('leads').insert({ organization_id: orgB.id, name: 'Segredo da B', owner_id: ownerB.id })

    const { data } = await ownerA.client.from('leads').select('name').eq('organization_id', orgB.id)
    expect(data).toEqual([])
  }, 30_000)
})
