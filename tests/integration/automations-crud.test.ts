import { describe, it, expect } from 'vitest'
import {
  createAutomationWithClient, updateAutomationWithClient, toggleAutomationActiveWithClient,
  deleteAutomationWithClient, listAutomationsForOrgWithClient, getAutomationWithClient,
} from '@/server/automations'

import { adminClient, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

const VALID_GRAPH = {
  nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }],
  edges: [],
}
const INVALID_GRAPH = { nodes: [], edges: [] } // sem nó de gatilho

describe('automations CRUD', () => {
  it('cria com grafo válido e rejeita grafo inválido com mensagem legível', async () => {
    const suffix = Date.now()
    const user = await takeIdentity()
    const client = user.client
    const { data: org } = await client.rpc('create_organization', { org_name: `CRUD A ${suffix}`, org_slug: `crud-a-${suffix}` })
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
    const user = await takeIdentity()
    const client = user.client
    const { data: org } = await client.rpc('create_organization', { org_name: `CRUD B ${suffix}`, org_slug: `crud-b-${suffix}` })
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
    const user1 = await takeIdentity()
    const client1 = user1.client
    const client2 = (await takeIdentity()).client
    const { data: org1 } = await client1.rpc('create_organization', { org_name: `CRUD C1 ${suffix}`, org_slug: `crud-c1-${suffix}` })
    await client2.rpc('create_organization', { org_name: `CRUD C2 ${suffix}`, org_slug: `crud-c2-${suffix}` })
    const created = await createAutomationWithClient(client1 as never, (org1 as { id: string }).id, {
      name: 'Só de C1', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user1.id,
    })

    const seenByOther = await getAutomationWithClient(client2 as never, created.id)
    expect(seenByOther).toBeNull()
  })
})
