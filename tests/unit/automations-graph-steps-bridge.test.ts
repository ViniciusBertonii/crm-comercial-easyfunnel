import { describe, it, expect } from 'vitest'
import { convertGraphToSteps } from '@/server/automations'
import type { AutomationGraph } from '@/lib/automation-graph'

// Task 13 (Fase 9.1): ponte entre o editor de canvas (grafo) e o motor novo
// (`steps`). O editor continua sendo a interface até a Fase 9.2 — o que muda
// é que create/updateAutomationWithClient passam a converter o grafo salvo
// para a lista de passos e gravar as duas colunas. `convertGraphToSteps` é a
// função pura que faz essa conversão e produz a mensagem que o usuário vê
// quando o grafo não pode ser convertido.
const no = (id: string, type: 'trigger' | 'condition' | 'action', data: unknown = {}) =>
  ({ id, type, position: { x: 0, y: 0 }, data }) as AutomationGraph['nodes'][number]

describe('convertGraphToSteps', () => {
  it('converte um grafo válido na lista de passos equivalente', () => {
    const grafo: AutomationGraph = {
      nodes: [no('t', 'trigger'), no('a1', 'action', { actionType: 'add_tag', params: { tagId: 'x' } })],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    const steps = convertGraphToSteps(grafo)
    expect(Array.isArray(steps)).toBe(true)
    expect(steps).toHaveLength(1)
    expect(steps[0].type).toBe('add_tag')
  })

  it('recusa com mensagem em português (não o reason técnico cru) quando o grafo não pode ser convertido', () => {
    // Cadeia de 5 condições em série (cada uma com ação distinta no ramo
    // "true" e uma ação final no ramo "false" da última) — grafo válido para
    // validateAutomationGraph, mas que ultrapassa MAX_NESTING_DEPTH quando
    // convertido em passos aninhados.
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

    let mensagem = ''
    expect(() => convertGraphToSteps(grafo)).toThrow()
    try {
      convertGraphToSteps(grafo)
    } catch (e) {
      mensagem = e instanceof Error ? e.message : ''
    }
    // Mensagem de usuário: explica o que fazer, não só repassa o reason técnico.
    expect(mensagem).toMatch(/não (foi possível|suporta)/i)
    expect(mensagem).not.toBe('')
  })
})
