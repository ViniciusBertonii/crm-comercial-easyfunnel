import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createAutomationWithClient, updateAutomationWithClient, toggleAutomationActiveWithClient,
  deleteAutomationWithClient, listAutomationsForOrgWithClient, getAutomationWithClient,
} from '@/server/automations'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}
async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

const VALID_GRAPH = {
  nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }],
  edges: [],
}
const INVALID_GRAPH = { nodes: [], edges: [] } // sem nó de gatilho

describe('automations CRUD', () => {
  it('cria com grafo válido e rejeita grafo inválido com mensagem legível', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`crud-a-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`crud-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CRUD A', org_slug: `crud-a-${suffix}` })
    const orgId = (org as { id: string }).id

    const created = await createAutomationWithClient(client as never, orgId, {
      name: 'Minha automação', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user.id,
    })
    expect(created.name).toBe('Minha automação')
    expect(created.is_active).toBe(true)

    await expect(
      createAutomationWithClient(client as never, orgId, {
        name: 'Quebrada', triggerType: 'lead_created', triggerConfig: {}, graph: INVALID_GRAPH, createdBy: user.id,
      })
    ).rejects.toThrow(/gatilho/)
  })

  it('atualiza, ativa/inativa e exclui', async () => {
    const suffix = Date.now()
    const user = await createConfirmedUser(`crud-b-${suffix}@teste.local`, 'senha-teste-123')
    const client = await signIn(`crud-b-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org } = await client.rpc('create_organization', { org_name: 'CRUD B', org_slug: `crud-b-${suffix}` })
    const orgId = (org as { id: string }).id
    const created = await createAutomationWithClient(client as never, orgId, {
      name: 'A', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user.id,
    })

    const updated = await updateAutomationWithClient(client as never, created.id, { name: 'A renomeada' })
    expect(updated.name).toBe('A renomeada')

    const toggled = await toggleAutomationActiveWithClient(client as never, created.id, false)
    expect(toggled.is_active).toBe(false)

    await deleteAutomationWithClient(client as never, created.id)
    const list = await listAutomationsForOrgWithClient(client as never, orgId)
    expect(list.find((a) => a.id === created.id)).toBeUndefined()
  })

  it('listAutomationsForOrgWithClient e getAutomationWithClient respeitam RLS cross-org', async () => {
    const suffix = Date.now()
    const user1 = await createConfirmedUser(`crud-c1-${suffix}@teste.local`, 'senha-teste-123')
    const client1 = await signIn(`crud-c1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`crud-c2-${suffix}@teste.local`, 'senha-teste-123')
    const client2 = await signIn(`crud-c2-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org1 } = await client1.rpc('create_organization', { org_name: 'CRUD C1', org_slug: `crud-c1-${suffix}` })
    await client2.rpc('create_organization', { org_name: 'CRUD C2', org_slug: `crud-c2-${suffix}` })
    const created = await createAutomationWithClient(client1 as never, (org1 as { id: string }).id, {
      name: 'Só de C1', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user1.id,
    })

    const seenByOther = await getAutomationWithClient(client2 as never, created.id)
    expect(seenByOther).toBeNull()
  })
})
