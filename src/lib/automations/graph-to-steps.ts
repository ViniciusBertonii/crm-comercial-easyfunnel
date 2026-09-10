import { AUTOMATION_ACTION_LABELS, type AutomationGraph, type AutomationNode } from '@/lib/automation-graph'
import { validateSteps, type AutomationStep, type AutomationStepList, type IfElsePath } from '@/lib/automations/steps'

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

  const resultado = converterAPartirDoGatilho(graph, gatilho.id, porId)
  if (!resultado.ok) return resultado

  // A análise estrutural acima (ciclo, convergência, aresta órfã) garante que
  // a conversão não perde nem duplica passo — mas não garante profundidade
  // dentro do limite: validateAutomationGraph (grafo antigo) não impõe
  // MAX_NESTING_DEPTH, então uma cadeia de condições em série (topologia
  // comum em automação legada real) é um grafo perfeitamente válido que gera
  // uma lista rejeitada por validateSteps. Fechar essa garantia "por
  // construção" seria replicar a regra de profundidade aqui, duplicando a
  // fonte da verdade que já existe em steps.ts; em vez disso, validamos o
  // resultado contra o próprio validador antes de devolver ok:true — assim
  // qualquer regra futura de validateSteps (não só profundidade) também fica
  // coberta automaticamente, sem precisar lembrar de replicá-la aqui.
  const validado = validateSteps(resultado.steps)
  if (!validado.valid) {
    return {
      ok: false,
      reason: `Grafo convertido não passa na validação da lista de passos: ${validado.errors.join('; ')}`,
    }
  }

  return { ok: true, steps: validado.steps }
}

function converterAPartirDoGatilho(
  graph: AutomationGraph,
  gatilhoId: string,
  porId: Map<string, AutomationNode>,
): Resultado {

  // Compartilhado por toda a conversão (não recriado por ramo/ chamada
  // recursiva de `seguir`). Num grafo válido isso nunca dispara, porque cada
  // nó tem no máximo 1 entrada — os dois ramos de um if/else são
  // necessariamente disjuntos. Se disparar, é porque o dado está corrompido
  // (ciclo, ou um nó alcançável por dois caminhos diferentes) e a conversão
  // é abortada em vez de continuar silenciosamente.
  const visitados = new Set<string>()

  function seguirDesde(atualIdInicial: string | undefined): Resultado {
    const lista: AutomationStepList = []
    let atualId = atualIdInicial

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

      // `walkGraph` (motor da Fase 6, `automation-graph.ts`) segue TODAS as
      // saídas de uma ação via `.filter()` — mesmo que `validateAutomationGraph`
      // proíba isso em código de aplicação (RPC de escrita), nada impede um
      // dado que já esteja no banco de ter mais de uma (seed, dado antigo
      // anterior à validação, edição direta). `.find()` aqui pegaria só a
      // primeira e descartaria as demais em silêncio, com `ok: true` — uma
      // automação que hoje roda N ações migraria rodando 1, sem log e sem
      // volta. Recusar é sempre melhor que converter parcialmente.
      const proximasSaidas = graph.edges.filter((e) => e.source === no.id)
      if (proximasSaidas.length > 1) {
        return {
          ok: false,
          reason: `Grafo corrompido: nó de ação "${no.id}" tem mais de uma saída (não suportado pela conversão linear).`,
        }
      }
      atualId = proximasSaidas[0]?.target
    }
    return { ok: true, steps: lista }
  }

  function seguir(deId: string, handle: 'true' | 'false'): Resultado {
    // Mesmo raciocínio da ação acima: `walkGraph` segue todas as arestas
    // "Sim"/"Não" via `.filter()`, então um nó de condição com 2+ saídas do
    // mesmo lado (dado corrompido, ou legado anterior à validação atual) roda
    // todas elas hoje. `.find()` pegaria só a primeira em silêncio.
    const saidas = graph.edges.filter((e) => e.source === deId && e.sourceHandle === handle)
    if (saidas.length > 1) {
      const rotulo = handle === 'true' ? 'Sim' : 'Não'
      return {
        ok: false,
        reason: `Grafo corrompido: nó de condição "${deId}" tem mais de uma saída "${rotulo}".`,
      }
    }
    return seguirDesde(saidas[0]?.target)
  }

  // O gatilho, ao contrário de ação (validateAutomationGraph limita a 1 saída)
  // e condição (exige exatamente 1 saída "Sim" e 1 "Não"), não tem restrição
  // de cardinalidade de saída — um gatilho com 2+ arestas (ações disparadas
  // em paralelo pelo mesmo evento) é um grafo legado válido e existe de
  // verdade (ver automações de seed). A lista de passos não tem conceito de
  // execução paralela, então cada ramo é convertido em sequência, na ordem em
  // que as arestas aparecem no grafo: nenhuma ação é perdida, só deixa de ser
  // simultânea (todas continuam sendo executadas, uma depois da outra).
  // Achado durante a Task 8 (script de migração): a versão anterior usava
  // `.find()` e convertia só a primeira aresta do gatilho, descartando as
  // demais em silêncio — sem erro, sem `ok: false` — porque a lista
  // resultante (truncada) ainda passava no `validateSteps`.
  const saidasDoGatilho = graph.edges.filter((e) => e.source === gatilhoId)
  const passos: AutomationStepList = []
  for (const saida of saidasDoGatilho) {
    const resultado = seguirDesde(saida.target)
    if (!resultado.ok) return resultado
    for (const passo of resultado.steps) passos.push({ ...passo, order: passos.length })
  }
  return { ok: true, steps: passos }
}

function converterNo(
  no: Extract<AutomationNode, { type: 'condition' | 'action' }>,
  ordem: number,
  seguir: (deId: string, handle: 'true' | 'false') => Resultado,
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
