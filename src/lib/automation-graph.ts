export type AutomationNodeType = 'trigger' | 'condition' | 'action'

// Espelha o enum automation_trigger_type (Task 1) como literal — evita puxar Database aqui só por
// causa de um tipo, e mantém este arquivo sem dependência do Supabase (é puro/testável sem banco).
export type AutomationTriggerType =
  | 'lead_created' | 'deal_created' | 'deal_stage_changed' | 'deal_won' | 'deal_lost'
  | 'tag_added' | 'field_changed' | 'task_completed' | 'deal_idle'

export type ConditionOperator =
  | 'equals' | 'not_equals' | 'gt' | 'lt' | 'gte' | 'lte' | 'between' | 'contains' | 'is_empty' | 'is_not_empty'

export type AutomationActionType =
  | 'create_task' | 'reassign' | 'move_stage' | 'add_tag' | 'remove_tag'
  | 'update_field' | 'create_deal' | 'log_activity' | 'create_alert'

export type ConditionNodeData = {
  field: string // 'record.<coluna>' ou 'custom:<definition_id>'
  operator: ConditionOperator
  value?: string | number | boolean | [string | number, string | number]
}

export type ActionNodeData = {
  actionType: AutomationActionType
  params: Record<string, unknown>
}

export type AutomationNode =
  | { id: string; type: 'trigger'; position: { x: number; y: number }; data: Record<string, never> }
  | { id: string; type: 'condition'; position: { x: number; y: number }; data: ConditionNodeData }
  | { id: string; type: 'action'; position: { x: number; y: number }; data: ActionNodeData }

export type AutomationEdge = {
  id: string
  source: string
  target: string
  sourceHandle?: 'true' | 'false' | null
}

export type AutomationGraph = {
  nodes: AutomationNode[]
  edges: AutomationEdge[]
}

export type GraphValidationResult = { valid: true } | { valid: false; errors: string[] }

export function validateAutomationGraph(graph: AutomationGraph): GraphValidationResult {
  const errors: string[] = []
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]))

  const triggerNodes = graph.nodes.filter((n) => n.type === 'trigger')
  if (triggerNodes.length !== 1) {
    errors.push(`O fluxo precisa de exatamente 1 nó de gatilho (encontrados: ${triggerNodes.length}).`)
  }

  for (const edge of graph.edges) {
    if (!nodesById.has(edge.source)) errors.push(`Aresta "${edge.id}" referencia um nó de origem inexistente.`)
    if (!nodesById.has(edge.target)) errors.push(`Aresta "${edge.id}" referencia um nó de destino inexistente.`)
  }
  if (errors.length > 0) return { valid: false, errors }

  for (const node of graph.nodes) {
    const outgoing = graph.edges.filter((e) => e.source === node.id)
    if (node.type === 'condition') {
      const trueEdges = outgoing.filter((e) => e.sourceHandle === 'true')
      const falseEdges = outgoing.filter((e) => e.sourceHandle === 'false')
      if (trueEdges.length > 1) errors.push(`Nó de condição "${node.id}" tem mais de uma saída "Sim".`)
      if (falseEdges.length > 1) errors.push(`Nó de condição "${node.id}" tem mais de uma saída "Não".`)
      if (trueEdges.length === 0) errors.push(`Nó de condição "${node.id}" não tem uma saída "Sim" conectada.`)
      if (falseEdges.length === 0) errors.push(`Nó de condição "${node.id}" não tem uma saída "Não" conectada.`)
      if (outgoing.some((e) => e.sourceHandle !== 'true' && e.sourceHandle !== 'false')) {
        errors.push(`Nó de condição "${node.id}" tem uma saída sem rótulo "Sim"/"Não".`)
      }
    }
    if (node.type === 'action' && outgoing.length > 1) {
      errors.push(`Nó de ação "${node.id}" tem mais de uma saída — ações encadeiam de forma linear.`)
    }
    if (node.type === 'trigger') {
      const incoming = graph.edges.filter((e) => e.target === node.id)
      if (incoming.length > 0) errors.push(`O nó de gatilho "${node.id}" não pode ter entrada.`)
    }
    if (node.type === 'action' || node.type === 'condition') {
      const incoming = graph.edges.filter((e) => e.target === node.id)
      if (incoming.length > 1) {
        errors.push(`Nó "${node.id}" tem mais de uma entrada — o fluxo não suporta nós convergentes (múltiplos caminhos levando ao mesmo nó).`)
      }
    }
  }
  if (errors.length > 0) return { valid: false, errors }

  // Ciclo: DFS com pilha de recursão (visiting = nós no caminho atual).
  const visiting = new Set<string>()
  const visited = new Set<string>()
  let hasCycle = false
  function dfs(nodeId: string) {
    if (hasCycle) return
    visiting.add(nodeId)
    for (const edge of graph.edges.filter((e) => e.source === nodeId)) {
      if (visiting.has(edge.target)) { hasCycle = true; return }
      if (!visited.has(edge.target)) dfs(edge.target)
    }
    visiting.delete(nodeId)
    visited.add(nodeId)
  }
  for (const node of graph.nodes) {
    if (!visited.has(node.id)) dfs(node.id)
  }
  if (hasCycle) errors.push('O fluxo tem um ciclo — uma automação não pode voltar a um nó já percorrido.')

  // Alcançabilidade a partir do gatilho (BFS).
  const trigger = triggerNodes[0]
  if (trigger) {
    const reachable = new Set<string>()
    const queue = [trigger.id]
    while (queue.length > 0) {
      const current = queue.shift()!
      if (reachable.has(current)) continue
      reachable.add(current)
      for (const edge of graph.edges.filter((e) => e.source === current)) queue.push(edge.target)
    }
    for (const node of graph.nodes) {
      if (!reachable.has(node.id)) errors.push(`O nó "${node.id}" não é alcançável a partir do gatilho.`)
    }
  }

  return errors.length === 0 ? { valid: true } : { valid: false, errors }
}

// Coage pra número quando o valor for um número de verdade OU uma string numérica não-vazia — o
// segundo caso é o normal quando o valor vem de um <input type="text"> do editor visual (Task 26),
// que sempre grava string. Sem essa coerção, toda condição numérica montada na UI (ex.: "valor do
// negócio > 5000") avaliava falso sempre, porque "5000" (string) !== 5000 (number) e
// typeof "5000" !== 'number' — achado C3 da revisão final de branch.
function toComparableNumber(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isNaN(n) ? null : n
  }
  return null
}

export function evaluateCondition(condition: ConditionNodeData, record: Record<string, unknown>): boolean {
  const actual = record[condition.field]
  const actualNum = toComparableNumber(actual)
  const conditionNum = toComparableNumber(condition.value)

  switch (condition.operator) {
    case 'equals':
      if (actualNum !== null && conditionNum !== null) return actualNum === conditionNum
      return actual === condition.value
    case 'not_equals':
      if (actualNum !== null && conditionNum !== null) return actualNum !== conditionNum
      return actual !== condition.value
    case 'gt': return actualNum !== null && conditionNum !== null && actualNum > conditionNum
    case 'lt': return actualNum !== null && conditionNum !== null && actualNum < conditionNum
    case 'gte': return actualNum !== null && conditionNum !== null && actualNum >= conditionNum
    case 'lte': return actualNum !== null && conditionNum !== null && actualNum <= conditionNum
    case 'between': {
      if (!Array.isArray(condition.value) || actualNum === null) return false
      const [min, max] = condition.value
      const minNum = toComparableNumber(min)
      const maxNum = toComparableNumber(max)
      if (minNum === null || maxNum === null) return false
      return actualNum >= minNum && actualNum <= maxNum
    }
    case 'contains': {
      if (Array.isArray(actual)) return actual.includes(condition.value)
      if (typeof actual === 'string' && typeof condition.value === 'string') return actual.includes(condition.value)
      return false
    }
    case 'is_empty': return actual === null || actual === undefined || actual === ''
    case 'is_not_empty': return actual !== null && actual !== undefined && actual !== ''
    default: return false
  }
}

export type WalkStep = {
  nodeId: string
  parentNodeId: string | null
  actionType: AutomationActionType
  params: Record<string, unknown>
}

// Assume um grafo já validado por validateAutomationGraph (sem ciclo, sem saída duplicada por
// handle) — por isso a fila nunca cresce sem limite. `parentNodeId` rastreia a ação mais próxima
// no caminho até aqui (atravessando condições sem resetar), usado por processAutomationJob (Fase
// 8.1, I2) pra pular descendentes de uma ação que falhou.
export function walkGraph(graph: AutomationGraph, record: Record<string, unknown>): WalkStep[] {
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]))
  const trigger = graph.nodes.find((n) => n.type === 'trigger')
  if (!trigger) return []

  const steps: WalkStep[] = []
  const queue: { nodeId: string; parentNodeId: string | null }[] =
    graph.edges.filter((e) => e.source === trigger.id).map((e) => ({ nodeId: e.target, parentNodeId: null }))
  const visited = new Set<string>()

  while (queue.length > 0) {
    const { nodeId, parentNodeId } = queue.shift()!
    if (visited.has(nodeId)) continue
    visited.add(nodeId)
    const node = nodesById.get(nodeId)
    if (!node) continue

    if (node.type === 'action') {
      steps.push({ nodeId: node.id, parentNodeId, actionType: node.data.actionType, params: node.data.params })
      for (const edge of graph.edges.filter((e) => e.source === node.id)) {
        queue.push({ nodeId: edge.target, parentNodeId: node.id })
      }
    } else if (node.type === 'condition') {
      const handle = evaluateCondition(node.data, record) ? 'true' : 'false'
      for (const edge of graph.edges.filter((e) => e.source === node.id && e.sourceHandle === handle)) {
        queue.push({ nodeId: edge.target, parentNodeId })
      }
    }
  }

  return steps
}

export const AUTOMATION_TRIGGER_LABELS: Record<AutomationTriggerType, string> = {
  lead_created: 'Lead criado',
  deal_created: 'Negócio criado',
  deal_stage_changed: 'Negócio mudou de etapa',
  deal_won: 'Negócio ganho',
  deal_lost: 'Negócio perdido',
  tag_added: 'Tag adicionada',
  field_changed: 'Campo alterado',
  task_completed: 'Tarefa concluída',
  deal_idle: 'Negócio parado',
}

export const AUTOMATION_ACTION_LABELS: Record<AutomationActionType, string> = {
  create_task: 'Criar tarefa',
  reassign: 'Alterar responsável',
  move_stage: 'Mover etapa',
  add_tag: 'Adicionar tag',
  remove_tag: 'Remover tag',
  update_field: 'Atualizar campo',
  create_deal: 'Criar negócio',
  log_activity: 'Registrar atividade',
  create_alert: 'Criar alerta',
}

export const CONDITION_OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: 'é igual a',
  not_equals: 'é diferente de',
  gt: 'maior que',
  lt: 'menor que',
  gte: 'maior ou igual a',
  lte: 'menor ou igual a',
  between: 'entre',
  contains: 'contém',
  is_empty: 'está vazio',
  is_not_empty: 'não está vazio',
}

export function generateNodeId(type: 'condition' | 'action'): string {
  return `${type}-${crypto.randomUUID()}`
}
