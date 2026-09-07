import { describe, it, expect, beforeAll } from 'vitest'

import { takeIdentity, type TestIdentity } from '../helpers/supabase'

describe('isolamento de companies entre organizações', () => {
  let clientA: TestIdentity['client']
  let clientB: TestIdentity['client']
  let orgAId: string
  let companyAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    const identityA = await takeIdentity()
    const identityB = await takeIdentity()
    expect(identityA.id).not.toBe(identityB.id)
    clientA = identityA.client
    clientB = identityB.client

    const { data: orgA, error: errA } = await clientA.rpc('create_organization', {
      org_name: 'Empresa A Org', org_slug: `comp-a-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id
    await clientB.rpc('create_organization', {
      org_name: 'Empresa B Org', org_slug: `comp-b-org-${suffix}`,
    })

    const { data: company, error: errCompany } = await clientA
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Acme Ltda' })
      .select()
      .single()
    if (errCompany) throw errCompany
    companyAId = company.id
  })

  it('usuário A vê a empresa que criou', async () => {
    const { data } = await clientA.from('companies').select('*').eq('id', companyAId)
    expect(data).toHaveLength(1)
  })

  it('usuário B não vê a empresa da organização A', async () => {
    const { data } = await clientB.from('companies').select('*').eq('id', companyAId)
    expect(data).toEqual([])
  })

  it('usuário B não consegue atualizar a empresa da organização A', async () => {
    const { data } = await clientB
      .from('companies')
      .update({ name: 'Hackeado' })
      .eq('id', companyAId)
      .select()
    expect(data).toEqual([])
  })

  it('usuário B não consegue inserir empresa na organização A', async () => {
    const { error } = await clientB
      .from('companies')
      .insert({ organization_id: orgAId, name: 'Empresa Falsa' })
    expect(error).not.toBeNull()
  })

  it('usuário B não consegue excluir a empresa da organização A', async () => {
    await clientB.from('companies').delete().eq('id', companyAId)
    const { data } = await clientA.from('companies').select('*').eq('id', companyAId)
    expect(data).toHaveLength(1)
  })
})
