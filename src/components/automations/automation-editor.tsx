'use client'

import { useCallback, useState } from 'react'
import {
  ReactFlow, ReactFlowProvider, Background, Controls, addEdge, useNodesState, useEdgesState,
  Handle, Position, type Node, type Edge, type Connection, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import {
  validateAutomationGraph, AUTOMATION_TRIGGER_LABELS, AUTOMATION_ACTION_LABELS, generateNodeId,
  type AutomationGraph, type AutomationNode, type AutomationTriggerType, type AutomationActionType,
} from '@/lib/automation-graph'
import { updateAutomation } from '@/server/automations.actions'
import { NodeConfigDialog } from './node-config-dialog'
import type { AutomationRow } from '@/server/automations'

function TriggerNodeView({ data }: NodeProps) {
  const triggerType = (data as { triggerType?: AutomationTriggerType }).triggerType
  return (
    <div className="rounded-md border border-destaque bg-destaque/10 px-3 py-2 text-sm font-medium text-destaque">
      Quando: {triggerType ? AUTOMATION_TRIGGER_LABELS[triggerType] : '…'}
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

function ConditionNodeView({ data }: NodeProps) {
  const d = data as { field?: string; operator?: string; value?: unknown }
  return (
    <div className="rounded-md border border-linha-forte bg-superficie px-3 py-2 text-sm">
      <Handle type="target" position={Position.Top} />
      Se: {d.field || '(configure)'} {d.operator ?? ''} {d.value != null ? String(d.value) : ''}
      <Handle type="source" position={Position.Bottom} id="true" style={{ left: '30%' }} className="!bg-ok" />
      <Handle type="source" position={Position.Bottom} id="false" style={{ left: '70%' }} className="!bg-texto-apagado" />
      <div className="mt-1 flex justify-between text-[10px] text-texto-suave"><span>Sim</span><span>Não</span></div>
    </div>
  )
}

function ActionNodeView({ data }: NodeProps) {
  const actionType = (data as { actionType?: AutomationActionType }).actionType
  return (
    <div className="rounded-md border border-linha-forte bg-superficie px-3 py-2 text-sm">
      <Handle type="target" position={Position.Top} />
      {actionType ? AUTOMATION_ACTION_LABELS[actionType] : '(configure)'}
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

const NODE_TYPES = { trigger: TriggerNodeView, condition: ConditionNodeView, action: ActionNodeView }

export function AutomationEditor({ automation, teams = [] }: { automation: AutomationRow; teams?: { id: string; name: string }[] }) {
  const initialGraph = automation.graph as unknown as AutomationGraph
  const [nodes, setNodes, onNodesChange] = useNodesState(initialGraph.nodes as unknown as Node[])
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialGraph.edges as unknown as Edge[])
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  const onConnect = useCallback((connection: Connection) => setEdges((eds) => addEdge(connection, eds)), [setEdges])

  function addNode(type: 'condition' | 'action') {
    const id = generateNodeId(type)
    const data = type === 'condition' ? { field: '', operator: 'equals', value: '' } : { actionType: 'create_task', params: {} }
    setNodes((nds) => [...nds, { id, type, position: { x: 250, y: 150 + nds.length * 90 }, data }])
  }

  function updateNodeData(nodeId: string, data: Record<string, unknown>) {
    setNodes((nds) => nds.map((n) => (n.id === nodeId ? { ...n, data } : n)))
  }

  async function handleSave() {
    const graph: AutomationGraph = {
      nodes: nodes as unknown as AutomationGraph['nodes'],
      edges: edges.map((e) => ({
        id: e.id, source: e.source, target: e.target,
        sourceHandle: (e.sourceHandle as 'true' | 'false' | null) ?? undefined,
      })),
    }
    const validation = validateAutomationGraph(graph)
    if (!validation.valid) { setErrors(validation.errors); return }
    setErrors([])
    setSaving(true)
    const result = await updateAutomation(automation.id, { graph })
    setSaving(false)
    if (!result.ok) setErrors([result.message])
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) as unknown as AutomationNode | undefined

  return (
    <div className="flex h-[calc(100vh-3.5rem)]">
      <aside className="w-48 shrink-0 space-y-2 border-r border-linha p-3">
        <button type="button" onClick={() => addNode('condition')} className="w-full rounded-md border border-linha px-2 py-1.5 text-sm hover:bg-superficie-2">+ Condição</button>
        <button type="button" onClick={() => addNode('action')} className="w-full rounded-md border border-linha px-2 py-1.5 text-sm hover:bg-superficie-2">+ Ação</button>
        <button
          type="button" onClick={handleSave} disabled={saving}
          className="w-full rounded-md bg-destaque px-2 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
        >
          {saving ? 'Salvando…' : 'Salvar'}
        </button>
        {errors.length > 0 && (
          <ul className="space-y-1 text-xs text-alerta">
            {errors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}
      </aside>
      <div className="flex-1">
        <ReactFlowProvider>
          <ReactFlow
            nodes={nodes} edges={edges} nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
            onNodeClick={(_, node) => setSelectedNodeId(node.id)}
            fitView
          >
            <Background /><Controls />
          </ReactFlow>
        </ReactFlowProvider>
      </div>
      {selectedNode && (
        <NodeConfigDialog
          node={selectedNode}
          teams={teams}
          onClose={() => setSelectedNodeId(null)}
          onSave={(data) => { updateNodeData(selectedNode.id, data); setSelectedNodeId(null) }}
        />
      )}
    </div>
  )
}
