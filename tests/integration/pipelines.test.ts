// tests/integration/pipelines.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { adminClient, takeIdentity, type TestIdentity } from '../helpers/supabase'

const admin = adminClient()

describe('isolamento de RLS em pipelines', () => {
  let clientA: TestIdentity['client']
  let clientB: TestIdentity['client']
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    // Duas identidades DISTINTAS do pool: o cursor avança a cada chamada. Cada uma já vem
    // com cliente próprio (`persistSession: false`), o que resolve a colisão de localStorage
    // do jsdom que antes exigia construir os dois clientes à mão aqui.
    const identityA = await takeIdentity()
    const identityB = await takeIdentity()
    // Se o pool encolher ou o cursor mudar e as duas pontas colapsarem na mesma identidade,
    // este teste de isolamento deixa de provar qualquer coisa — quebre alto, não em silêncio.
    expect(identityA.id).not.toBe(identityB.id)
    clientA = identityA.client
    clientB = identityB.client

    const { data: orgA } = await clientA.rpc('create_organization', { org_name: 'Org Pipe A', org_slug: `org-pipe-a-${suffix}` })
    orgAId = (orgA as { id: string }).id

    // Usuário B precisa ser admin de uma organização própria e diferente
    // (não apenas "sem organização nenhuma"), para que os testes de isolamento
    // verifiquem de fato o isolamento entre duas organizações reais — mesmo
    // padrão adotado em rls-isolation.test.ts (Task 6).
    await clientB.rpc('create_organization', { org_name: 'Org Pipe B', org_slug: `org-pipe-b-${suffix}` })
  })

  it('usuário B não consegue inserir um pipeline na organização A', async () => {
    const { error } = await clientB.from('pipelines').insert({ organization_id: orgAId, name: 'Pipeline invasor' })
    expect(error).not.toBeNull()
  })

  it('usuário A consegue criar um pipeline com etapas na própria organização', async () => {
    const { data: pipeline, error } = await clientA
      .from('pipelines')
      .insert({ organization_id: orgAId, name: 'Vendas' })
      .select()
      .single()
    expect(error).toBeNull()

    const { error: stagesError } = await clientA.from('pipeline_stages').insert([
      { pipeline_id: pipeline!.id, name: 'Novo Lead', position: 0 },
      { pipeline_id: pipeline!.id, name: 'Fechado ganho', position: 1 },
    ])
    expect(stagesError).toBeNull()
  })

  it('usuário B não vê os pipelines da organização A', async () => {
    const { data } = await clientB.from('pipelines').select('*').eq('organization_id', orgAId)
    expect(data).toEqual([])
  })
})
