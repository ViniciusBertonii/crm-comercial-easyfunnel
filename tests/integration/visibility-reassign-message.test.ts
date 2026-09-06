import { describe, it, expect } from 'vitest'
import { takeIdentity, adminClient } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'
import { updateContactWithClient } from '@/server/contacts'
import { bulkUpdateOwnerWithClient } from '@/server/bulk-actions'
import { REASSIGN_OUT_OF_SCOPE_MESSAGE } from '@/server/visibility-errors'

describe('mensagem de reatribuição fora de escopo', () => {
  it('chega em português tanto no update individual quanto no em massa', async () => {
    const admin = adminClient()
    const owner = await takeIdentity()
    const vendedor = await takeIdentity()
    const estranho = await takeIdentity()

    const org = await createOrganizationWithClient(owner.client, `Msg ${Date.now()}`)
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

    await expect(
      updateContactWithClient(vendedor.client, contact!.id, { owner_id: estranho.id })
    ).rejects.toThrow(REASSIGN_OUT_OF_SCOPE_MESSAGE)

    await expect(
      bulkUpdateOwnerWithClient(vendedor.client, 'contact', [contact!.id], estranho.id)
    ).rejects.toThrow(REASSIGN_OUT_OF_SCOPE_MESSAGE)
  }, 30_000)
})
