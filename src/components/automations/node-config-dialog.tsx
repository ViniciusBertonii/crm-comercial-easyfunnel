'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import {
  AUTOMATION_ACTION_LABELS, CONDITION_OPERATOR_LABELS,
  type AutomationNode, type AutomationActionType, type ConditionOperator,
} from '@/lib/automation-graph'

const ACTION_ORDER: AutomationActionType[] = [
  'create_task', 'reassign', 'move_stage', 'add_tag', 'remove_tag',
  'update_field', 'create_deal', 'log_activity', 'create_alert',
]
const OPERATOR_ORDER: ConditionOperator[] = [
  'equals', 'not_equals', 'gt', 'lt', 'gte', 'lte', 'between', 'contains', 'is_empty', 'is_not_empty',
]

function TextField({
  id, label, value, onChange, type = 'text',
}: { id: string; label: string; value: unknown; onChange: (value: string) => void; type?: string }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-gray-500">{label}</label>
      <input
        id={id} type={type} value={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
      />
    </div>
  )
}

function ActionParamsFields({
  actionType, params, onChange,
}: {
  actionType: AutomationActionType
  params: Record<string, unknown>
  onChange: (params: Record<string, unknown>) => void
}) {
  const set = (key: string, value: unknown) => onChange({ ...params, [key]: value })

  switch (actionType) {
    case 'create_task':
      return (
        <>
          <TextField id="ncp-title" label="Título" value={params.title} onChange={(v) => set('title', v)} />
          <TextField id="ncp-due-in-days" label="Prazo (dias)" type="number" value={params.dueInDays} onChange={(v) => set('dueInDays', Number(v))} />
        </>
      )
    case 'reassign':
      return <TextField id="ncp-user-id" label="ID do usuário fixo" value={params.userId} onChange={(v) => set('userId', v)} />
    case 'move_stage':
      return <TextField id="ncp-stage-id" label="ID da etapa" value={params.stageId} onChange={(v) => set('stageId', v)} />
    case 'add_tag':
    case 'remove_tag':
      return <TextField id="ncp-tag-id" label="ID da tag" value={params.tagId} onChange={(v) => set('tagId', v)} />
    case 'update_field':
      return (
        <>
          <TextField id="ncp-field-key" label="Chave (custom:<id>)" value={params.fieldKey} onChange={(v) => set('fieldKey', v)} />
          <TextField id="ncp-value" label="Valor" value={params.value} onChange={(v) => set('value', v)} />
        </>
      )
    case 'create_deal':
      return (
        <>
          <TextField id="ncp-deal-title" label="Título do negócio" value={params.title} onChange={(v) => set('title', v)} />
          <TextField id="ncp-pipeline-id" label="ID do pipeline" value={params.pipelineId} onChange={(v) => set('pipelineId', v)} />
          <TextField id="ncp-deal-stage-id" label="ID da etapa" value={params.stageId} onChange={(v) => set('stageId', v)} />
        </>
      )
    case 'log_activity':
      return <TextField id="ncp-result" label="Resultado" value={params.result} onChange={(v) => set('result', v)} />
    case 'create_alert':
      return (
        <>
          <TextField id="ncp-recipient-id" label="ID do destinatário" value={params.recipientId} onChange={(v) => set('recipientId', v)} />
          <TextField id="ncp-alert-title" label="Título do alerta" value={params.title} onChange={(v) => set('title', v)} />
        </>
      )
    default:
      return null
  }
}

export function NodeConfigDialog({
  node, onClose, onSave,
}: {
  node: AutomationNode
  onClose: () => void
  onSave: (data: Record<string, unknown>) => void
}) {
  const [data, setData] = useState<Record<string, unknown>>(node.data as Record<string, unknown>)

  function handleSave(event: React.FormEvent) {
    event.preventDefault()
    onSave(data)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{node.type === 'condition' ? 'Configurar condição' : 'Configurar ação'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-3">
          {node.type === 'condition' && (
            <>
              <div>
                <label htmlFor="nc-field" className="block text-xs text-gray-500">Campo</label>
                <input
                  id="nc-field" value={String(data.field ?? '')}
                  onChange={(e) => setData({ ...data, field: e.target.value })}
                  placeholder="record.value ou custom:<id>"
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="nc-operator" className="block text-xs text-gray-500">Operador</label>
                <select
                  id="nc-operator" value={String(data.operator ?? 'equals')}
                  onChange={(e) => setData({ ...data, operator: e.target.value })}
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                >
                  {OPERATOR_ORDER.map((op) => <option key={op} value={op}>{CONDITION_OPERATOR_LABELS[op]}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="nc-value" className="block text-xs text-gray-500">Valor</label>
                <input
                  id="nc-value" value={String(data.value ?? '')}
                  onChange={(e) => setData({ ...data, value: e.target.value })}
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                />
              </div>
            </>
          )}
          {node.type === 'action' && (
            <>
              <div>
                <label htmlFor="nc-action-type" className="block text-xs text-gray-500">Ação</label>
                <select
                  id="nc-action-type" value={String((data as { actionType?: string }).actionType ?? 'create_task')}
                  onChange={(e) => setData({ ...data, actionType: e.target.value, params: {} })}
                  className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
                >
                  {ACTION_ORDER.map((a) => <option key={a} value={a}>{AUTOMATION_ACTION_LABELS[a]}</option>)}
                </select>
              </div>
              <ActionParamsFields
                actionType={((data as { actionType?: AutomationActionType }).actionType) ?? 'create_task'}
                params={(data as { params?: Record<string, unknown> }).params ?? {}}
                onChange={(params) => setData({ ...data, params })}
              />
            </>
          )}
          <DialogFooter>
            <button type="button" onClick={onClose} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm">Cancelar</button>
            <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">Salvar nó</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
