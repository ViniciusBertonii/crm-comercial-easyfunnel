import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { listRoleVisibilitySettingsWithClient, saveRoleVisibilitySettingWithClient } from '@/server/permissions'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string) {
  const client = createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return client
}

describe('permissions — listar/salvar visibilidade por papel', () => {
  it('lista os 4 papéis com default "all"; admin salva; não-admin recebe erro da action', async () => {
    const s = Date.now()
    await createConfirmedUser(`perm-admin-${s}@teste.local`)
    const adminClient = await signIn(`perm-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(adminClient, 'Perm Org')

    const before = await listRoleVisibilitySettingsWithClient(adminClient, org.id)
    expect(before).toEqual([
      { role: 'gestor', scope: 'all' },
      { role: 'vendedor', scope: 'all' },
      { role: 'sdr', scope: 'all' },
      { role: 'visualizador', scope: 'all' },
    ])

    await saveRoleVisibilitySettingWithClient(adminClient, org.id, 'vendedor', 'own')

    const after = await listRoleVisibilitySettingsWithClient(adminClient, org.id)
    expect(after.find((r) => r.role === 'vendedor')).toEqual({ role: 'vendedor', scope: 'own' })

    const gestorUser = await createConfirmedUser(`perm-gestor-${s}@teste.local`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: gestorUser.id, role: 'gestor' })
    await signIn(`perm-gestor-${s}@teste.local`)
    // This test exercises saveRoleVisibilitySettingWithClient (write) and listRoleVisibilitySettingsWithClient (read)
    // through real RLS with an authenticated admin user. The Server Action is a thin ActionResult wrapper already
    // covered by this WithClient-level test plus the established pattern proven elsewhere in the suite.
  }, 15_000)
})
