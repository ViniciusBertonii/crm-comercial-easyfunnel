import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'

describe('pool de identidades de teste', () => {
  it('entrega identidades autenticadas distintas e utilizáveis em orgs novas', async () => {
    const admin = adminClient()
    const a = await takeIdentity()
    const b = await takeIdentity()

    expect(a.id).not.toEqual(b.id)

    // A identidade veio autenticada: cria organização sem nenhum signInWithPassword novo.
    const org = await createOrganizationWithClient(a.client, `Pool Org ${Date.now()}`)
    expect(org.id).toBeTruthy()

    // A segunda identidade é anexável à mesma organização com o papel que o teste quiser.
    const { error } = await admin
      .from('memberships')
      .insert({ organization_id: org.id, user_id: b.id, role: 'vendedor' })
    expect(error).toBeNull()

    // E enxerga a organização pela RLS, provando que a sessão injetada é real.
    const { data } = await b.client.from('organizations').select('id').eq('id', org.id)
    expect(data).toEqual([{ id: org.id }])
  }, 30_000)
})
