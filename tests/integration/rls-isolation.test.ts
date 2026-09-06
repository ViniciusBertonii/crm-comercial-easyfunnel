import { describe, it, expect, beforeAll } from 'vitest'
import { takeIdentity, anonClient, type TestIdentity } from '../helpers/supabase'

describe('isolamento de RLS entre organizações', () => {
  let clientA: TestIdentity['client']
  let clientB: TestIdentity['client']
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    // Duas identidades DISTINTAS do pool (duas chamadas separadas a takeIdentity, o
    // cursor avança a cada uma): o teste de isolamento não prova nada se A e B forem
    // o mesmo usuário. Cada identidade do pool já tem sessão isolada (client próprio,
    // persistSession:false), o que resolve a colisão de localStorage do jsdom.
    const identityA = await takeIdentity()
    const identityB = await takeIdentity()
    // Trava em código o que o Step 4 do brief exige: se o pool encolher ou a lógica do
    // cursor mudar e as duas pontas colapsarem na mesma identidade, o teste de
    // isolamento deixa de provar qualquer coisa — quebre alto aqui, não em silêncio.
    expect(identityA.id).not.toBe(identityB.id)
    clientA = identityA.client
    clientB = identityB.client

    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: `Organização A ${suffix}`,
      org_slug: `org-a-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientB.rpc('create_organization', {
      org_name: `Organização B ${suffix}`,
      org_slug: `org-b-${suffix}`,
    })
  })

  it('usuário B não vê a organização A em um select', async () => {
    const { data } = await clientB.from('organizations').select('*').eq('id', orgAId)
    expect(data).toEqual([])
  })

  it('usuário B não vê memberships da organização A', async () => {
    const { data } = await clientB.from('memberships').select('*').eq('organization_id', orgAId)
    expect(data).toEqual([])
  })

  it('usuário A consegue ver e gerenciar a organização A', async () => {
    const { data } = await clientA.from('organizations').select('*').eq('id', orgAId)
    expect(data).toHaveLength(1)
  })

  it('create_invitation falha para quem não é admin da organização alvo', async () => {
    const { error } = await clientB.rpc('create_invitation', {
      p_organization_id: orgAId,
      p_email: 'intruso@teste.local',
      p_role: 'vendedor',
    })
    expect(error).not.toBeNull()
  })

  it('usuário não autenticado (anon) recebe erro de permissão explícito ao chamar as RPCs, não um erro incidental', async () => {
    const anon = anonClient()

    const { error: errOrg } = await anon.rpc('create_organization', {
      org_name: 'Org Anônima',
      org_slug: `org-anon-${Date.now()}`,
    })
    expect(errOrg?.code).toBe('42501')

    const { error: errInv } = await anon.rpc('create_invitation', {
      p_organization_id: orgAId,
      p_email: 'intruso@teste.local',
      p_role: 'vendedor',
    })
    expect(errInv?.code).toBe('42501')

    const { error: errAccept } = await anon.rpc('accept_invitation', {
      p_token: '00000000-0000-0000-0000-000000000000',
    })
    expect(errAccept?.code).toBe('42501')
  })
})
