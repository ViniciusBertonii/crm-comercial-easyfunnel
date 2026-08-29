import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createOrganizationWithClient, slugify } from '@/server/organizations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('slugify', () => {
  it('remove acentos e espacos', () => {
    expect(slugify('Steel Fit Academias')).toBe('steel-fit-academias')
  })
})

describe('createOrganizationWithClient', () => {
  it('cria a organizacao e o usuario vira admin', async () => {
    const email = `org-owner-${Date.now()}@teste.local`
    await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
    const client = createClient(url, anonKey)
    await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })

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
