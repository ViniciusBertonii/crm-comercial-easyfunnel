import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient, slugify } from '@/server/organizations'

import { adminClient, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

describe('slugify', () => {
  it('remove acentos e espacos', () => {
    expect(slugify('Steel Fit Academias')).toBe('steel-fit-academias')
  })
})

describe('createOrganizationWithClient', () => {
  it('cria a organizacao e o usuario vira admin', async () => {
    const client = (await takeIdentity()).client

    const organization = await createOrganizationWithClient(client, 'Minha Empresa')
    expect(organization.name).toBe('Minha Empresa')

    const { data: memberships } = await admin
      .from('memberships')
      .select('role')
      .eq('organization_id', organization.id)

    expect(memberships).toHaveLength(1)
    expect(memberships![0].role).toBe('admin')
  })
})
