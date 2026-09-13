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

const TASK_TYPE_LABELS: Record<string, string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião',
  follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}
const TASK_TYPE_ORDER = ['call', 'whatsapp', 'email', 'meeting', 'follow_up', 'general', 'other']

const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  call: 'Ligação', meeting: 'Reunião', message: 'Mensagem', email: 'E-mail',
  note: 'Nota', follow_up: 'Follow-up', custom: 'Personalizada',
}
const ACTIVITY_TYPE_ORDER = ['call', 'meeting', 'message', 'email', 'note', 'follow_up', 'custom']

// Params iniciais por tipo de ação — os campos abaixo (`type`, `mode`, `activityType`) são
// exigidos pela RPC correspondente sem default SQL algum; sem um valor inicial aqui, salvar o nó
// sem tocar no <select> desses campos deixaria `params` sem a chave e a RPC falharia com PGRST202
// (achado C2 da revisão final de branch).
const DEFAULT_PARAMS_BY_ACTION_TYPE: Partial<Record<AutomationActionType, Record<string, unknown>>> = {
  create_task: { type: 'call' },
  reassign: { mode: 'fixed' },
  log_activity: { activityType: 'note' },
}

function TextField({
  id, label, value, onChange, type = 'text',
}: { id: string; label: string; value: unknown; onChange: (value: string) => void; type?: string }) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-texto-suave">{label}</label>
      <input
        id={id} type={type} value={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
      />
    </div>
  )
}

function ActionParamsFields({
  actionType, params, onChange, teams,
}: {
  actionType: AutomationActionType
  params: Record<string, unknown>
  onChange: (params: Record<string, unknown>) => void
  teams: { id: string; name: string }[]
}) {
  const set = (key: string, value: unknown) => onChange({ ...params, [key]: value })

  switch (actionType) {
    case 'create_task':
      return (
        <>
          <TextField id="ncp-title" label="Título" value={params.title} onChange={(v) => set('title', v)} />
          <div>
            <label htmlFor="ncp-task-type" className="block text-xs text-texto-suave">Tipo de tarefa</label>
            <select
              id="ncp-task-type" value={String(params.type ?? 'call')}
              onChange={(e) => set('type', e.target.value)}
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            >
              {TASK_TYPE_ORDER.map((t) => <option key={t} value={t}>{TASK_TYPE_LABELS[t]}</option>)}
            </select>
          </div>
          <TextField id="ncp-due-in-days" label="Prazo (dias)" type="number" value={params.dueInDays} onChange={(v) => set('dueInDays', Number(v))} />
          <TextField id="ncp-assignee-id" label="ID do responsável (opcional)" value={params.assigneeId} onChange={(v) => set('assigneeId', v || undefined)} />
        </>
      )
    case 'reassign': {
      const mode = String(params.mode ?? 'fixed')
      return (
        <>
          <div>
            <label htmlFor="ncp-reassign-mode" className="block text-xs text-texto-suave">Modo</label>
            <select
              id="ncp-reassign-mode" value={mode}
              onChange={(e) => set('mode', e.target.value)}
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            >
              <option value="fixed">Usuário fixo</option>
              <option value="round_robin">Round-robin (rodízio)</option>
            </select>
          </div>
          {mode === 'round_robin' ? (
            <>
              <TextField
                id="ncp-member-ids" label="IDs dos membros (separados por vírgula)"
                value={Array.isArray(params.memberIds) ? (params.memberIds as string[]).join(',') : ''}
                onChange={(v) => set('memberIds', v.split(',').map((s) => s.trim()).filter(Boolean))}
              />
              <div>
                <label htmlFor="ncp-team-id" className="block text-xs text-texto-suave">Equipe (alternativa: expande para os membros na execução)</label>
                <select
                  id="ncp-team-id" value={String(params.teamId ?? '')}
                  onChange={(e) => set('teamId', e.target.value || undefined)}
                  className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
                >
                  <option value="">(nenhuma)</option>
                  {/* Se o teamId salvo não corresponde a nenhuma equipe atual (equipe excluída
                      depois de configurada), preserva a opção órfã em vez de deixar o <select>
                      cair silenciosamente na primeira equipe da lista ao renderizar. */}
                  {Boolean(params.teamId) && !teams.some((t) => t.id === params.teamId) && (
                    <option value={String(params.teamId)}>Equipe não encontrada (ID: {String(params.teamId)})</option>
                  )}
                  {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {Boolean(params.teamId) && !teams.some((t) => t.id === params.teamId) && (
                  <p className="mt-1 text-xs text-alerta">
                    A equipe salva neste nó não existe mais (foi excluída). Escolha outra ou salve para manter o ID atual.
                  </p>
                )}
                {teams.length === 0 && (
                  <p className="mt-1 text-xs text-texto-suave">
                    Nenhuma equipe cadastrada nesta organização. Crie uma em /settings/teams para usar round-robin por equipe.
                  </p>
                )}
              </div>
            </>
          ) : (
            <TextField id="ncp-user-id" label="ID do usuário fixo" value={params.userId} onChange={(v) => set('userId', v)} />
          )}
        </>
      )
    }
    case 'move_stage':
      return (
        <>
          <TextField id="ncp-stage-id" label="ID da etapa" value={params.stageId} onChange={(v) => set('stageId', v)} />
          <TextField id="ncp-loss-reason-id" label="ID do motivo de perda (obrigatório se a etapa for de perda)" value={params.lossReasonId} onChange={(v) => set('lossReasonId', v || undefined)} />
        </>
      )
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
      return (
        <>
          <div>
            <label htmlFor="ncp-activity-type" className="block text-xs text-texto-suave">Tipo de atividade</label>
            <select
              id="ncp-activity-type" value={String(params.activityType ?? 'note')}
              onChange={(e) => set('activityType', e.target.value)}
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            >
              {ACTIVITY_TYPE_ORDER.map((t) => <option key={t} value={t}>{ACTIVITY_TYPE_LABELS[t]}</option>)}
            </select>
          </div>
          <TextField id="ncp-result" label="Resultado" value={params.result} onChange={(v) => set('result', v)} />
        </>
      )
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
  node, onClose, onSave, teams = [],
}: {
  node: AutomationNode
  onClose: () => void
  onSave: (data: Record<string, unknown>) => void
  teams?: { id: string; name: string }[]
}) {
  const [data, setData] = useState<Record<string, unknown>>(() => {
    const initial = node.data as Record<string, unknown>
    if (node.type !== 'action') return initial
    const actionType = (initial as { actionType?: AutomationActionType }).actionType
    const defaults = actionType ? DEFAULT_PARAMS_BY_ACTION_TYPE[actionType] : undefined
    if (!defaults) return initial
    // Mescla os defaults sob os params reais já existentes — se o nó já tinha valores configurados
    // (edição de um nó existente), eles prevalecem; só as chaves ausentes ganham o default.
    const params = { ...defaults, ...(initial as { params?: Record<string, unknown> }).params }
    return { ...initial, params }
  })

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
                <label htmlFor="nc-field" className="block text-xs text-texto-suave">Campo</label>
                <input
                  id="nc-field" value={String(data.field ?? '')}
                  onChange={(e) => setData({ ...data, field: e.target.value })}
                  placeholder="record.value, record.tags ou custom:<id>"
                  className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="nc-operator" className="block text-xs text-texto-suave">Operador</label>
                <select
                  id="nc-operator" value={String(data.operator ?? 'equals')}
                  onChange={(e) => setData({ ...data, operator: e.target.value })}
                  className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
                >
                  {OPERATOR_ORDER.map((op) => <option key={op} value={op}>{CONDITION_OPERATOR_LABELS[op]}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="nc-value" className="block text-xs text-texto-suave">Valor</label>
                <input
                  id="nc-value" value={String(data.value ?? '')}
                  onChange={(e) => setData({ ...data, value: e.target.value })}
                  className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
                />
              </div>
            </>
          )}
          {node.type === 'action' && (
            <>
              <div>
                <label htmlFor="nc-action-type" className="block text-xs text-texto-suave">Ação</label>
                <select
                  id="nc-action-type" value={String((data as { actionType?: string }).actionType ?? 'create_task')}
                  onChange={(e) => {
                    const newActionType = e.target.value as AutomationActionType
                    setData({ ...data, actionType: newActionType, params: DEFAULT_PARAMS_BY_ACTION_TYPE[newActionType] ?? {} })
                  }}
                  className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
                >
                  {ACTION_ORDER.map((a) => <option key={a} value={a}>{AUTOMATION_ACTION_LABELS[a]}</option>)}
                </select>
              </div>
              <ActionParamsFields
                actionType={((data as { actionType?: AutomationActionType }).actionType) ?? 'create_task'}
                params={(data as { params?: Record<string, unknown> }).params ?? {}}
                onChange={(params) => setData({ ...data, params })}
                teams={teams}
              />
            </>
          )}
          <DialogFooter>
            <button type="button" onClick={onClose} className="rounded-md border border-linha px-3 py-1.5 text-sm">Cancelar</button>
            <button type="submit" className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">Salvar nó</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
