import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { listRoleVisibilitySettingsWithClient, saveRoleVisibilitySettingWithClient } from '@/server/permissions'

import { adminClient, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

describe('permissions — listar/salvar visibilidade por papel', () => {
  it('lista os 4 papéis com default "all"; admin salva; não-admin recebe erro da action', async () => {
    const s = Date.now()
    const ownerIdentity = await takeIdentity()
    const ownerClient = ownerIdentity.client
    const org = await createOrganizationWithClient(ownerClient, 'Perm Org')

    const before = await listRoleVisibilitySettingsWithClient(ownerClient, org.id)
    expect(before).toEqual([
      { role: 'gestor', scope: 'all' },
      { role: 'vendedor', scope: 'all' },
      { role: 'sdr', scope: 'all' },
      { role: 'visualizador', scope: 'all' },
    ])

    await saveRoleVisibilitySettingWithClient(ownerClient, org.id, 'vendedor', 'own')

    const after = await listRoleVisibilitySettingsWithClient(ownerClient, org.id)
    expect(after.find((r) => r.role === 'vendedor')).toEqual({ role: 'vendedor', scope: 'own' })

    const gestorIdentity = await takeIdentity()
    expect(ownerIdentity.id).not.toBe(gestorIdentity.id)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: gestorIdentity.id, role: 'gestor' })
    const gestorClient = gestorIdentity.client

    await expect(
      saveRoleVisibilitySettingWithClient(gestorClient, org.id, 'vendedor', 'own'),
    ).rejects.toThrow()
  }, 15_000)
})
