import { describe, it, expect } from 'vitest'
import { validateAutomationGraph, evaluateCondition, walkGraph, generateNodeId, type AutomationGraph } from '@/lib/automation-graph'

function node(id: string, type: 'trigger' | 'condition' | 'action', data: unknown = {}) {
  return { id, type, position: { x: 0, y: 0 }, data } as AutomationGraph['nodes'][number]
}

describe('validateAutomationGraph', () => {
  it('aceita um fluxo linear simples: gatilho → ação', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'create_task', params: {} })],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    expect(validateAutomationGraph(graph)).toEqual({ valid: true })
  })

  it('aceita ramificação verdadeira com os dois caminhos de uma condição', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        node('a1', 'action', { actionType: 'add_tag', params: {} }),
        node('a2', 'action', { actionType: 'reassign', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    expect(validateAutomationGraph(graph)).toEqual({ valid: true })
  })

  it('rejeita mais de um nó de gatilho', () => {
    const graph: AutomationGraph = { nodes: [node('t1', 'trigger'), node('t2', 'trigger')], edges: [] }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors[0]).toMatch(/exatamente 1 nó de gatilho/)
  })

  it('rejeita ciclo', () => {
    // Cicло isolado (a1 <-> a2, desconectado do gatilho): se t->a1 também existisse, a1 teria
    // 2 entradas (de t e do back-edge de a2) e cairia no novo check de nó convergente (Fase 8.1,
    // finding 1) antes de chegar na detecção de ciclo — todo ciclo alcançável do gatilho tem por
    // definição um nó de entrada com in-degree >= 2. Isolado do gatilho, testa só a detecção de
    // ciclo (DFS roda sobre todos os nós, não só os alcançáveis a partir do gatilho).
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'add_tag', params: {} }), node('a2', 'action', { actionType: 'remove_tag', params: {} })],
      edges: [
        { id: 'e2', source: 'a1', target: 'a2' },
        { id: 'e3', source: 'a2', target: 'a1' },
      ],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('ciclo'))).toBe(true)
  })

  it('rejeita nó não alcançável a partir do gatilho', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'add_tag', params: {} }), node('orphan', 'action', { actionType: 'remove_tag', params: {} })],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('orphan'))).toBe(true)
  })

  it('rejeita nó de ação com mais de uma saída', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('a1', 'action', { actionType: 'add_tag', params: {} }), node('a2', 'action', { actionType: 'remove_tag', params: {} }), node('a3', 'action', { actionType: 'create_alert', params: {} })],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 'a1', target: 'a2' },
        { id: 'e3', source: 'a1', target: 'a3' },
      ],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('mais de uma saída'))).toBe(true)
  })

  it('rejeita condição com só o ramo "Sim" conectado', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        node('a1', 'action', { actionType: 'add_tag', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
      ],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('saída "Não" conectada'))).toBe(true)
  })

  it('rejeita condição sem nenhum ramo conectado', () => {
    const graph: AutomationGraph = {
      nodes: [node('t', 'trigger'), node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 })],
      edges: [{ id: 'e1', source: 't', target: 'c1' }],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) {
      expect(result.errors.some((e) => e.includes('saída "Sim" conectada'))).toBe(true)
      expect(result.errors.some((e) => e.includes('saída "Não" conectada'))).toBe(true)
    }
  })

  it('rejeita nó convergente (duas arestas de entrada de ações independentes)', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('a1', 'action', { actionType: 'add_tag', params: {} }),
        node('a2', 'action', { actionType: 'reassign', params: {} }),
        node('a3', 'action', { actionType: 'log_activity', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 't', target: 'a2' },
        { id: 'e3', source: 'a1', target: 'a3' },
        { id: 'e4', source: 'a2', target: 'a3' },
      ],
    }
    const result = validateAutomationGraph(graph)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors.some((e) => e.includes('nós convergentes'))).toBe(true)
  })
})

describe('evaluateCondition', () => {
  const record = { 'record.value': 8000, 'record.status': 'novo', 'record.tags': ['quente', 'vip'], 'record.empty': null }

  it('equals / not_equals', () => {
    expect(evaluateCondition({ field: 'record.status', operator: 'equals', value: 'novo' }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.status', operator: 'not_equals', value: 'novo' }, record)).toBe(false)
  })

  it('gt / lt / gte / lte', () => {
    expect(evaluateCondition({ field: 'record.value', operator: 'gt', value: 5000 }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.value', operator: 'lt', value: 5000 }, record)).toBe(false)
    expect(evaluateCondition({ field: 'record.value', operator: 'gte', value: 8000 }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.value', operator: 'lte', value: 8000 }, record)).toBe(true)
  })

  it('between', () => {
    expect(evaluateCondition({ field: 'record.value', operator: 'between', value: [1000, 9000] }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.value', operator: 'between', value: [1000, 2000] }, record)).toBe(false)
  })

  it('contains em array e em string', () => {
    expect(evaluateCondition({ field: 'record.tags', operator: 'contains', value: 'vip' }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.status', operator: 'contains', value: 'nov' }, record)).toBe(true)
  })

  it('is_empty / is_not_empty', () => {
    expect(evaluateCondition({ field: 'record.empty', operator: 'is_empty' }, record)).toBe(true)
    expect(evaluateCondition({ field: 'record.status', operator: 'is_not_empty' }, record)).toBe(true)
  })

  it('evaluateCondition compara numericamente mesmo quando o valor da condição é uma string (vindo do editor visual — achado C3)', () => {
    expect(evaluateCondition({ field: 'record.value', operator: 'gt', value: '5000' }, { 'record.value': 8000 })).toBe(true)
    expect(evaluateCondition({ field: 'record.value', operator: 'gt', value: '5000' }, { 'record.value': 2000 })).toBe(false)
    expect(evaluateCondition({ field: 'record.value', operator: 'equals', value: '5000' }, { 'record.value': 5000 })).toBe(true)
    expect(evaluateCondition({ field: 'record.name', operator: 'equals', value: 'Ana' }, { 'record.name': 'Ana' })).toBe(true)
    expect(evaluateCondition({ field: 'record.name', operator: 'equals', value: 'Ana' }, { 'record.name': 'Bia' })).toBe(false)
  })
})

describe('walkGraph', () => {
  it('percorre uma cadeia linear de ações na ordem', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('a1', 'action', { actionType: 'create_task', params: { title: 'Ligar' } }),
        node('a2', 'action', { actionType: 'add_tag', params: { tagId: 'x' } }),
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }, { id: 'e2', source: 'a1', target: 'a2' }],
    }
    const steps = walkGraph(graph, {})
    expect(steps.map((s) => s.actionType)).toEqual(['create_task', 'add_tag'])
  })

  it('segue o branch verdadeiro quando a condição passa, e só ele', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        node('a1', 'action', { actionType: 'reassign', params: {} }),
        node('a2', 'action', { actionType: 'add_tag', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    const steps = walkGraph(graph, { 'record.value': 8000 })
    expect(steps.map((s) => s.actionType)).toEqual(['reassign'])
  })

  it('segue o branch falso quando a condição não passa', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('c1', 'condition', { field: 'record.value', operator: 'gt', value: 5000 }),
        node('a1', 'action', { actionType: 'reassign', params: {} }),
        node('a2', 'action', { actionType: 'add_tag', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'false' },
      ],
    }
    const steps = walkGraph(graph, { 'record.value': 100 })
    expect(steps.map((s) => s.actionType)).toEqual(['add_tag'])
  })

  it('marca o nó-pai (ação mais próxima) de cada passo — nulo quando vem direto do gatilho', () => {
    const graph: AutomationGraph = {
      nodes: [
        node('t', 'trigger'),
        node('a1', 'action', { actionType: 'create_task', params: {} }),
        node('a2', 'action', { actionType: 'add_tag', params: {} }),
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }, { id: 'e2', source: 'a1', target: 'a2' }],
    }
    const steps = walkGraph(graph, {})
    expect(steps.map((s) => ({ nodeId: s.nodeId, parentNodeId: s.parentNodeId }))).toEqual([
      { nodeId: 'a1', parentNodeId: null },
      { nodeId: 'a2', parentNodeId: 'a1' },
    ])
  })
})

describe('generateNodeId', () => {
  it('gera ids únicos mesmo chamado em sequência imediata', () => {
    const ids = new Set(Array.from({ length: 20 }, () => generateNodeId('action')))
    expect(ids.size).toBe(20)
  })

  it('prefixa o id com o tipo do nó', () => {
    expect(generateNodeId('condition')).toMatch(/^condition-/)
    expect(generateNodeId('action')).toMatch(/^action-/)
  })
})
