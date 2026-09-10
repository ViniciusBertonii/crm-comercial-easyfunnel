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

  it('converte gatilho com duas saídas (ações em paralelo) sem perder nenhuma — achado real na Task 8', () => {
    // validateAutomationGraph não restringe a cardinalidade de saída do
    // gatilho (só limita ação a 1 saída) — um gatilho disparando duas ações
    // em paralelo é grafo legado válido e existe de verdade (seed de
    // demonstração: "Lead novo → tarefa de contato + alerta"). A versão
    // anterior do conversor convertia só a primeira aresta e descartava a
    // segunda em silêncio (ok:true com 1 passo em vez de 2).
    const grafo: AutomationGraph = {
      nodes: [
        no('t', 'trigger'),
        no('a1', 'action', { actionType: 'create_task', params: {} }),
        no('a2', 'action', { actionType: 'create_alert', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 't', target: 'a2' },
      ],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.steps).toHaveLength(2)
      expect(r.steps.map((s) => s.id)).toEqual(['a1', 'a2'])
      expect(r.steps.map((s) => s.order)).toEqual([0, 1])
    }
  })

  it('recusa em vez de truncar quando um nó de ação tem mais de uma saída — fix round 1', () => {
    // validateAutomationGraph proíbe isso em código de aplicação, mas o dado
    // já gravado no banco não passa por essa checagem de novo (seed insere
    // direto; não há constraint no banco) — e `walkGraph` (motor da Fase 6)
    // segue TODAS as saídas de uma ação via `.filter()`, então um grafo assim
    // roda as duas hoje. A versão anterior do conversor usava `.find()` e
    // convertia só a primeira, silenciosamente.
    const grafo: AutomationGraph = {
      nodes: [
        no('t', 'trigger'),
        no('a1', 'action', { actionType: 'add_tag', params: {} }),
        no('a2', 'action', { actionType: 'remove_tag', params: {} }),
        no('a3', 'action', { actionType: 'log_activity', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'a1' },
        { id: 'e2', source: 'a1', target: 'a2' },
        { id: 'e3', source: 'a1', target: 'a3' },
      ],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/mais de uma saída/)
  })

  it('recusa em vez de truncar quando um nó de condição tem duas saídas "Sim" — fix round 1', () => {
    // Mesmo raciocínio: `walkGraph` segue todas as arestas "Sim" via
    // `.filter()`. `validateAutomationGraph` rejeitaria este grafo na escrita
    // via RPC, mas o script de migração lê o que já está no banco.
    const grafo: AutomationGraph = {
      nodes: [
        no('t', 'trigger'),
        no('c1', 'condition', { field: 'record.value', operator: 'gt', value: 1 }),
        no('a1', 'action', { actionType: 'add_tag', params: {} }),
        no('a2', 'action', { actionType: 'remove_tag', params: {} }),
        no('a3', 'action', { actionType: 'log_activity', params: {} }),
      ],
      edges: [
        { id: 'e1', source: 't', target: 'c1' },
        { id: 'e2', source: 'c1', target: 'a1', sourceHandle: 'true' },
        { id: 'e3', source: 'c1', target: 'a2', sourceHandle: 'true' },
        { id: 'e4', source: 'c1', target: 'a3', sourceHandle: 'false' },
      ],
    }
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/mais de uma saída "Sim"/)
  })

  it('recusa em vez de devolver ok:true quando 5+ condições em série ultrapassam MAX_NESTING_DEPTH', () => {
    // validateAutomationGraph (grafo antigo) não impõe limite de profundidade,
    // e condições em série é topologia plausível numa automação legada real:
    // c1 -> (false) c2 -> (false) c3 -> (false) c4 -> (false) c5, cada uma com
    // uma ação distinta no ramo "true". Convertido, c5 cai no 6º nível de
    // aninhamento — acima do MAX_NESTING_DEPTH (5) que validateSteps aplica.
    const nodes: AutomationGraph['nodes'] = [no('t', 'trigger')]
    const edges: AutomationGraph['edges'] = [{ id: 'e-t', source: 't', target: 'c1' }]
    for (let i = 1; i <= 5; i++) {
      const condId = `c${i}`
      const actionId = `a${i}`
      nodes.push(no(condId, 'condition', { field: 'record.value', operator: 'gt', value: i }))
      nodes.push(no(actionId, 'action', { actionType: 'add_tag', params: {} }))
      edges.push({ id: `e-${condId}-true`, source: condId, target: actionId, sourceHandle: 'true' })
      if (i < 5) {
        edges.push({ id: `e-${condId}-false`, source: condId, target: `c${i + 1}`, sourceHandle: 'false' })
      } else {
        nodes.push(no('a-last', 'action', { actionType: 'remove_tag', params: {} }))
        edges.push({ id: `e-${condId}-false`, source: condId, target: 'a-last', sourceHandle: 'false' })
      }
    }
    const grafo: AutomationGraph = { nodes, edges }

    // A garantia central: se validateSteps rejeitaria o resultado, graphToSteps
    // nunca pode devolver ok:true — mesmo que a análise estrutural (ciclo,
    // convergência, aresta órfã) não tenha achado problema nenhum.
    const r = graphToSteps(grafo)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/[Aa]ninhamento/)
  })
})
