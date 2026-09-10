import { describe, it, expect } from 'vitest'
import { graphToSteps } from '@/lib/automations/graph-to-steps'
import { validateSteps } from '@/lib/automations/steps'
import type { AutomationGraph } from '@/lib/automation-graph'

const no = (id: string, type: 'trigger' | 'condition' | 'action', data: unknown = {}) =>
  ({ id, type, position: { x: 0, y: 0 }, data }) as AutomationGraph['nodes'][number]

describe('graphToSteps', () => {
  it('converte cadeia linear em lista ordenada', () => {
    const grafo: AutomationGraph = {
      nodes: [no('t', 'trigger'), no('a1', 'action', { actionType: 'add_tag', params: { tagId: 'x' } })],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.steps).toHaveLength(1)
      expect(r.steps[0].type).toBe('add_tag')
      expect(r.steps[0].order).toBe(0)
    }
  })

  it('converte condição em if_else com dois caminhos', () => {
    const grafo: AutomationGraph = {
      nodes: [
        no('t', 'trigger'),
        no('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        no('a1', 'action', { actionType: 'add_tag', params: {} }),
        no('a2', 'action', { actionType: 'reassign', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(true)
    if (r.ok) {
      const passo = r.steps[0] as { type: string; paths: { label: string; steps: unknown[] }[] }
      expect(passo.type).toBe('if_else')
      expect(passo.paths).toHaveLength(2)
      expect(passo.paths[1].label).toBe('Senão')
    }
  })

  it('o resultado da conversão sempre passa no validateSteps', () => {
    const grafo: AutomationGraph = {
      nodes: [
        no('t', 'trigger'),
        no('c1', 'condition', { field: 'record.value', operator: 'gt', value: 1 }),
        no('a1', 'action', { actionType: 'create_task', params: {} }),
        no('a2', 'action', { actionType: 'create_alert', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(true)
    if (r.ok) expect(validateSteps(r.steps).valid).toBe(true)
  })

  it('recusa grafo sem gatilho em vez de produzir lista vazia silenciosa', () => {
    const r = graphToSteps({ nodes: [], edges: [] })
    expect(r.ok).toBe(false)
  })

  it('recusa grafo com ciclo em vez de entrar em loop infinito', () => {
    // t -> a1 -> a2 -> a1 (ciclo). Não deveria existir num grafo válido, mas
    // um dado corrompido não pode travar a migração.
    const grafo: AutomationGraph = {
      nodes: [
        no('t', 'trigger'),
        no('a1', 'action', { actionType: 'add_tag', params: {} }),
        no('a2', 'action', { actionType: 'remove_tag', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 'a1', target: 'a2' },
        { id: 'e3', source: 'a2', target: 'a1' },
      ],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(false)
  })

  it('recusa nó alcançável por dois caminhos diferentes em vez de duplicar id ou truncar em silêncio', () => {
    // c1 aponta 'true' e 'false' para o MESMO nó a1 — um grafo assim não deveria
    // existir (validateAutomationGraph exige 1 entrada por nó), mas se um dado
    // corrompido chegar aqui não pode virar id duplicado nem passo perdido.
    const grafo: AutomationGraph = {
      nodes: [
        no('t', 'trigger'),
        no('c1', 'condition', { field: 'record.value', operator: 'gt', value: 1 }),
        no('a1', 'action', { actionType: 'add_tag', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a1', sourceHandle: 'false' },
      ],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(false)
  })

  it('recusa aresta que aponta para nó inexistente em vez de truncar em silêncio', () => {
    const grafo: AutomationGraph = {
      nodes: [no('t', 'trigger')],
      edges: [{ id: 'e1', source: 't', target: 'fantasma' }],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(false)
  })
})
