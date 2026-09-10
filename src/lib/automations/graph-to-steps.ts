import { AUTOMATION_ACTION_LABELS, type AutomationGraph, type AutomationNode } from '@/lib/automation-graph'
import type { AutomationStep, AutomationStepList, IfElsePath } from '@/lib/automations/steps'

type Resultado = { ok: true; steps: AutomationStepList } | { ok: false; reason: string }

// Converte o grafo da Fase 6 na lista da Fase 9. Roda uma vez, na migração de
// dados (Task 8), mas é testado como código normal: se converter errado, não
// há backup para voltar — o projeto está no plano Free do Supabase, sem PITR.
//
// Premissa: o grafo já passou por validateAutomationGraph (1 gatilho, sem
// ciclo, sem nó convergente — cada ação/condição tem no máximo 1 entrada).
// Ainda assim, tratamos o grafo como dado não confiável na hora de converter:
// qualquer coisa que quebre essa premissa (ciclo, nó revisitado por dois
// caminhos, aresta apontando pra um nó inexistente) aborta a conversão
// inteira com { ok: false } em vez de produzir uma lista truncada ou com id
// duplicado. Ver task-7-report.md para a análise dos três pontos de risco.
export function graphToSteps(graph: AutomationGraph): Resultado {
  const gatilho = graph.nodes.find((n) => n.type === 'trigger')
  if (!gatilho) return { ok: false, reason: 'Grafo sem nó de gatilho.' }

  const porId = new Map(graph.nodes.map((n) => [n.id, n]))

  // Compartilhado por toda a conversão (não recriado por ramo/ chamada
  // recursiva de `seguir`). Num grafo válido isso nunca dispara, porque cada
  // nó tem no máximo 1 entrada — os dois ramos de um if/else são
  // necessariamente disjuntos. Se disparar, é porque o dado está corrompido
  // (ciclo, ou um nó alcançável por dois caminhos diferentes) e a conversão
  // é abortada em vez de continuar silenciosamente.
  const visitados = new Set<string>()

  function seguir(deId: string, handle?: 'true' | 'false'): Resultado {
    const saida = graph.edges.find((e) => e.source === deId && (handle === undefined || e.sourceHandle === handle))
    const lista: AutomationStepList = []
    let atualId = saida?.target

    while (atualId) {
      if (visitados.has(atualId)) {
        return {
          ok: false,
          reason: `Grafo corrompido: nó "${atualId}" alcançado mais de uma vez (ciclo ou nó convergente não suportado).`,
        }
      }
      visitados.add(atualId)

      const no = porId.get(atualId)
      if (!no) {
        return { ok: false, reason: `Grafo corrompido: aresta aponta para o nó inexistente "${atualId}".` }
      }
      if (no.type === 'trigger') {
        return { ok: false, reason: `Grafo corrompido: nó de gatilho "${no.id}" encontrado fora da posição inicial.` }
      }

      const convertido = converterNo(no, lista.length, seguir)
      if (!convertido.ok) return convertido
      lista.push(convertido.step)

      if (no.type === 'condition') break // if/else consome os dois ramos dentro de converterNo
      atualId = graph.edges.find((e) => e.source === no.id)?.target
    }
    return { ok: true, steps: lista }
  }

  return seguir(gatilho.id)
}

function converterNo(
  no: Extract<AutomationNode, { type: 'condition' | 'action' }>,
  ordem: number,
  seguir: (deId: string, handle?: 'true' | 'false') => Resultado,
): { ok: true; step: AutomationStep } | { ok: false; reason: string } {
  if (no.type === 'condition') {
    const ramoSim = seguir(no.id, 'true')
    if (!ramoSim.ok) return ramoSim
    const ramoNao = seguir(no.id, 'false')
    if (!ramoNao.ok) return ramoNao

    // Sufixo com ":" (não presente nos ids gerados por generateNodeId, que usam
    // "-") para o id do caminho nunca colidir com o id de outro nó do grafo.
    const paths: IfElsePath[] = [
      { id: `${no.id}:sim`, label: 'Sim', conditions: [no.data], steps: ramoSim.steps },
      { id: `${no.id}:nao`, label: 'Senão', conditions: [], steps: ramoNao.steps },
    ]
    return { ok: true, step: { id: no.id, order: ordem, type: 'if_else', name: 'Condição', paths } }
  }

  return {
    ok: true,
    step: {
      id: no.id,
      order: ordem,
      type: no.data.actionType,
      name: AUTOMATION_ACTION_LABELS[no.data.actionType],
      attributes: no.data.params ?? {},
    },
  }
}
