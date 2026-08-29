// tests/integration/pipelines.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('isolamento de RLS em pipelines', () => {
  let clientA: ReturnType<typeof createClient>
  let clientB: ReturnType<typeof createClient>
  let orgAId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await admin.auth.admin.createUser({ email: `pipe-a-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true })
    await admin.auth.admin.createUser({ email: `pipe-b-${suffix}@teste.local`, password: 'senha-teste-123', email_confirm: true })

    // Cada cliente precisa de uma sessão isolada: sem isso, os dois clientes
    // (usuário A e usuário B) compartilhariam o mesmo localStorage do jsdom e a
    // sessão de um sobrescreveria a do outro, invalidando o teste de isolamento
    // (mesmo cuidado adotado em rls-isolation.test.ts).
    clientA = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    await clientA.auth.signInWithPassword({ email: `pipe-a-${suffix}@teste.local`, password: 'senha-teste-123' })
    clientB = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
    await clientB.auth.signInWithPassword({ email: `pipe-b-${suffix}@teste.local`, password: 'senha-teste-123' })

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
