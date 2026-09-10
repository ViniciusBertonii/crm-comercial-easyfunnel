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

// Cadeia de 5 condições em série, cada uma com ação distinta no ramo "true" e
// uma ação final no ramo "false" da última: válida para validateAutomationGraph
// (sem ciclo, sem convergência, cada condição com "Sim"/"Não" conectados), mas
// convertida em passos ultrapassa MAX_NESTING_DEPTH (5) — ver graph-to-steps.ts.
function buildDeeplyNestedGraph() {
  const nodes: { id: string; type: string; position: { x: number; y: number }; data: unknown }[] = [
    { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
  ]
  const edges: { id: string; source: string; target: string; sourceHandle?: 'true' | 'false' }[] = [
    { id: 'e-t', source: 't', target: 'c1' },
  ]
  for (let i = 1; i <= 5; i++) {
    const condId = `c${i}`
    const actionId = `a${i}`
    nodes.push({ id: condId, type: 'condition', position: { x: 0, y: 0 }, data: { field: 'record.value', operator: 'gt', value: i } })
    nodes.push({ id: actionId, type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'add_tag', params: {} } })
    edges.push({ id: `e-${condId}-true`, source: condId, target: actionId, sourceHandle: 'true' })
    if (i < 5) {
      edges.push({ id: `e-${condId}-false`, source: condId, target: `c${i + 1}`, sourceHandle: 'false' })
    } else {
      nodes.push({ id: 'a-last', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'remove_tag', params: {} } })
      edges.push({ id: `e-${condId}-false`, source: condId, target: 'a-last', sourceHandle: 'false' })
    }
  }
  return { nodes, edges }
}
const DEEPLY_NESTED_GRAPH = buildDeeplyNestedGraph()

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
    // Ponte da Fase 9.1 (Task 13): grava também `steps`, convertido do grafo,
    // para o motor novo (`automation-enrollments.ts`) já poder lê-lo.
    expect(Array.isArray(created.steps)).toBe(true)

    await expect(
      createAutomationWithClient(client as never, orgId, {
        name: 'Quebrada', triggerType: 'lead_created', triggerConfig: {}, graph: INVALID_GRAPH, createdBy: user.id,
      })
    ).rejects.toThrow(/gatilho/)

    // Grafo válido para o editor de canvas (validateAutomationGraph aceita),
    // mas que graphToSteps recusa por ultrapassar o limite de aninhamento —
    // Task 13 exige que isso vire uma recusa de salvamento com mensagem
    // amigável, não um `steps` truncado ou um throw técnico cru.
    await expect(
      createAutomationWithClient(client as never, orgId, {
        name: 'Aninhada demais', triggerType: 'lead_created', triggerConfig: {},
        graph: DEEPLY_NESTED_GRAPH, createdBy: user.id,
      })
    ).rejects.toThrow(/Não foi possível salvar/)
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

    // Update com novo grafo também regrava `steps` (não fica preso ao valor da criação).
    const updatedGraph = await updateAutomationWithClient(client as never, created.id, {
      graph: {
        nodes: [
          { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
          { id: 'a1', type: 'action', position: { x: 0, y: 100 }, data: { actionType: 'add_tag', params: { tagId: 'x' } } },
        ],
        edges: [{ id: 'e1', source: 't', target: 'a1' }],
      } as never,
    })
    expect(Array.isArray(updatedGraph.steps)).toBe(true)
    expect((updatedGraph.steps as unknown[]).length).toBe(1)

    const toggled = await toggleAutomationActiveWithClient(client as never, created.id, false)
    expect(toggled.is_active).toBe(false)

    await deleteAutomationWithClient(client as never, created.id)
    const list = await listAutomationsForOrgWithClient(client as never, orgId)
    expect(list.find((a) => a.id === created.id)).toBeUndefined()
  })

  // Regressão (revisão final da Fase 9.1): um grafo SÓ-GATILHO é válido para
  // `validateAutomationGraph` e converte para lista VAZIA. Sem guarda, abrir e
  // salvar no editor uma automação que já tem passos APAGA os passos, sem
  // erro nenhum. É o caso da 4ª automação do seed hoje, e de qualquer
  // automação autorada direto em `steps` a partir da 9.2.
  it('não apaga os passos existentes quando a conversão do grafo resulta em lista vazia', async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const user = await takeIdentity()
    const client = user.client
    const { data: org } = await client.rpc('create_organization', { org_name: `CRUD D ${suffix}`, org_slug: `crud-d-${suffix}` })
    const orgId = (org as { id: string }).id

    const created = await createAutomationWithClient(client as never, orgId, {
      name: 'Com passos escritos à mão', triggerType: 'lead_created', triggerConfig: {}, graph: VALID_GRAPH, createdBy: user.id,
    })
    // Passos escritos direto na coluna (é o que o seed faz, e o que a UI da
    // 9.2 vai fazer): o grafo continua só-gatilho.
    const passos = [
      { id: 'p1', order: 0, type: 'add_tag', name: 'Etiquetar', attributes: { tagId: crypto.randomUUID() } },
      { id: 'p2', order: 1, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 1, unit: 'hours' } },
    ]
    const { error: erroDeEscrita } = await admin
      .from('automations').update({ steps: passos as never }).eq('id', created.id)
    expect(erroDeEscrita).toBeNull()

    // Salvar no editor: o grafo só-gatilho volta como está.
    const salvo = await updateAutomationWithClient(client as never, created.id, {
      name: 'Renomeada no editor', graph: VALID_GRAPH as never,
    })
    expect(salvo.name).toBe('Renomeada no editor')
    expect((salvo.steps as unknown[]).length).toBe(2)
    expect(salvo.steps).toEqual(passos)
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
