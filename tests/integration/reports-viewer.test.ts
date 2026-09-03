// tests/integration/reports-viewer.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveViewerMembership } from '@/server/reports/viewer'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient<Database>(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'senha-teste-123',
    email_confirm: true,
  })
  if (error) throw error
  return data.user!
}

async function signIn(email: string) {
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return client
}

describe('resolveViewerMembership', () => {
  it('retorna organizationId e role da primeira membership por created_at', async () => {
    const suffix = Date.now()
    const email = `viewer-membership-${suffix}@teste.local`
    const user = await createConfirmedUser(email)
    const client = await signIn(email)
    const org = await createOrganizationWithClient(client, 'Viewer Org')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', org.id)
      .eq('user_id', user.id)

    const result = await resolveViewerMembership(client, user.id)
    expect(result.organizationId).toBe(org.id)
    expect(result.role).toBe('gestor')
  }, 30_000)
})
