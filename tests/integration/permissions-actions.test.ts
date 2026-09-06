import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { listRoleVisibilitySettingsWithClient, saveRoleVisibilitySettingWithClient } from '@/server/permissions'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('permissions — listar/salvar visibilidade por papel', () => {
  it('lista os 4 papéis com default "all"; admin salva; não-admin recebe erro da action', async () => {
    const s = Date.now()
    await createConfirmedUser(`perm-admin-${s}@teste.local`)
    const ownerClient = await signIn(`perm-admin-${s}@teste.local`)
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

    const gestorUser = await createConfirmedUser(`perm-gestor-${s}@teste.local`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: gestorUser.id, role: 'gestor' })
    const gestorClient = await signIn(`perm-gestor-${s}@teste.local`)

    await expect(
      saveRoleVisibilitySettingWithClient(gestorClient, org.id, 'vendedor', 'own'),
    ).rejects.toThrow()
  }, 15_000)
})
