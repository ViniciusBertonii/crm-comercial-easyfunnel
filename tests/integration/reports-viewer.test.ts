// tests/integration/reports-viewer.test.ts
import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveViewerMembership } from '@/server/reports/viewer'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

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
