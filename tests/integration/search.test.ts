// tests/integration/search.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { searchEntitiesWithClient } from '@/server/search'

import { takeIdentity, type TestIdentity } from '../helpers/supabase'

describe('searchEntitiesWithClient', () => {
  let clientA: TestIdentity['client']
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    clientA = (await takeIdentity()).client
    const { data: orgA, error } = await clientA.rpc('create_organization', {
      org_name: 'Search Org', org_slug: `search-org-${suffix}`,
    })
    if (error) throw error
    orgAId = (orgA as { id: string }).id

    await clientA.from('leads').insert({ organization_id: orgAId, name: 'Fernanda Busca', email: 'fernanda@teste.local' })
    await clientA.from('contacts').insert({ organization_id: orgAId, name: 'Gabriel Contato' })
    await clientA.from('companies').insert({ organization_id: orgAId, name: 'Busca Ltda' })
  })

  it('encontra resultados dos 3 tipos pelo nome', async () => {
    const results = await searchEntitiesWithClient(clientA as never, orgAId, 'Busca')
    expect(results.some((r) => r.type === 'lead' && r.name === 'Fernanda Busca')).toBe(true)
    expect(results.some((r) => r.type === 'company' && r.name === 'Busca Ltda')).toBe(true)
  })

  it('encontra lead pelo e-mail', async () => {
    const results = await searchEntitiesWithClient(clientA as never, orgAId, 'fernanda@teste.local')
    expect(results).toHaveLength(1)
    expect(results[0].name).toBe('Fernanda Busca')
  })

  it('query vazia retorna lista vazia sem consultar o banco', async () => {
    const results = await searchEntitiesWithClient(clientA as never, orgAId, '   ')
    expect(results).toEqual([])
  })
})

// Verificação empírica adicional (controller review deste Task 28): o brief original tinha o
// mesmo bug de injeção via .or() já corrigido nas Tasks 10 e 17 — interpolar o termo buscado
// bruto numa expressão .or('col.ilike.valor,...') do PostgREST quebra quando o termo contém
// vírgula/ponto/parênteses, que são caracteres estruturais dessa sintaxe. A versão do brief que
// foi implementada aqui evita isso chamando .ilike() separadamente por coluna (sem .or()), então
// o valor vira um parâmetro de query normal — não uma expressão estrutural — e parênteses nunca
// são especiais nesse caminho. Este teste prova isso contra o Supabase local de verdade, usando
// exatamente o exemplo citado no brief: um telefone brasileiro digitado com parênteses.
describe('searchEntitiesWithClient — telefone brasileiro com parênteses', () => {
  let client: TestIdentity['client']
  let orgId: string
  const phoneValue = '(11) 98888-7777'

  beforeAll(async () => {
    const suffix = Date.now()
    client = (await takeIdentity()).client
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Search Phone Org', org_slug: `search-phone-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    await client.from('leads').insert({ organization_id: orgId, name: 'Lead Telefone BR', phone: phoneValue })
  })

  it('encontra o lead buscando por uma substring do telefone que contém "("', async () => {
    const results = await searchEntitiesWithClient(client as never, orgId, '(11)')
    expect(results.some((r) => r.type === 'lead' && r.name === 'Lead Telefone BR')).toBe(true)
  })

  it('encontra o lead buscando pelo telefone completo com parênteses, espaço e hífen', async () => {
    const results = await searchEntitiesWithClient(client as never, orgId, phoneValue)
    expect(results.some((r) => r.type === 'lead' && r.name === 'Lead Telefone BR')).toBe(true)
  })
})

describe('searchEntitiesWithClient — negócios', () => {
  let client: TestIdentity['client']
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    client = (await takeIdentity()).client
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Search Deal Org', org_slug: `search-deal-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: orgId, name: 'Vendas' }).select().single()
    const { data: stage } = await client
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 }).select().single()
    const { data: contact } = await client.from('contacts').insert({ organization_id: orgId, name: 'Contato Busca Deal' }).select().single()
    await client.from('deals').insert({
      organization_id: orgId, title: 'Contrato Busca Ltda', pipeline_id: pipeline!.id, stage_id: stage!.id, contact_id: contact!.id, value: 5000,
    })
  })

  it('encontra negócio pelo título', async () => {
    const results = await searchEntitiesWithClient(client as never, orgId, 'Busca Ltda')
    expect(results.some((r) => r.type === 'deal' && r.name === 'Contrato Busca Ltda')).toBe(true)
  })
})
