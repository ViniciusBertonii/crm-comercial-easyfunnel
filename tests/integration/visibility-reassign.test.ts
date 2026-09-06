import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'

describe('reatribuição fora do escopo de visibilidade', () => {
  it('é recusada e NÃO altera o banco', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const estranho = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `Reassign ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendedor.id, role: 'vendedor' },
      { organization_id: org.id, user_id: estranho.id, role: 'vendedor' },
    ])
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Alvo', owner_id: vendedor.id })
      .select()
      .single()

    // O vendedor tenta transferir o próprio contato para alguém fora do escopo dele.
    const { error } = await vendedor.client
      .from('contacts')
      .update({ owner_id: estranho.id })
      .eq('id', contact!.id)
      .select()
      .single()

    expect(error).not.toBeNull()

    // O coração do teste: o banco NÃO mudou. É a divergência silenciosa que esta fase elimina.
    const { data: after } = await admin
      .from('contacts')
      .select('owner_id')
      .eq('id', contact!.id)
      .single()
    expect(after!.owner_id).toEqual(vendedor.id)
  }, 30_000)

  it('permite desatribuir (owner_id = null) em qualquer escopo', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `Unassign ${Date.now()}`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: vendedor.id, role: 'vendedor' })
    await admin
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Solto', owner_id: vendedor.id })
      .select()
      .single()

    const { error } = await vendedor.client
      .from('contacts')
      .update({ owner_id: null })
      .eq('id', contact!.id)
      .select()
      .single()

    expect(error).toBeNull()
  }, 30_000)

  it('admin transfere para qualquer membro, porque enxerga tudo', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const a = await takeIdentity()
    const b = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `AdminReassign ${Date.now()}`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: a.id, role: 'vendedor' },
      { organization_id: org.id, user_id: b.id, role: 'vendedor' },
    ])

    const { data: contact } = await admin
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Transferível', owner_id: a.id })
      .select()
      .single()

    // `owner` é o admin da organização (criou-a).
    const { error } = await owner.client
      .from('contacts')
      .update({ owner_id: b.id })
      .eq('id', contact!.id)
      .select()
      .single()

    expect(error).toBeNull()
  }, 30_000)
})
