'use client'

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import type { GoalInput, GoalRow, GoalScope } from '@/server/goals'
import type { GoalMetric } from '@/lib/reports/shared'

const METRIC_OPTIONS: { value: GoalMetric; label: string }[] = [
  { value: 'revenue_won', label: 'Receita ganha' },
  { value: 'deals_won', label: 'Negócios ganhos' },
  { value: 'deals_created', label: 'Negócios criados' },
  { value: 'meetings_held', label: 'Reuniões realizadas' },
  { value: 'activities_logged', label: 'Atividades registradas' },
]

const SCOPE_OPTIONS: { value: GoalScope; label: string }[] = [
  { value: 'organization', label: 'Organização inteira' },
  { value: 'team', label: 'Equipe' },
  { value: 'user', label: 'Pessoa' },
]

export type GoalFormResult = { ok: true } | { ok: false; message: string }

export function GoalFormDialog({
  open,
  onOpenChange,
  organizationId,
  mode,
  initial = null,
  teams,
  orgMembers,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  organizationId: string
  mode: 'create' | 'edit'
  initial?: GoalRow | null
  teams: { id: string; name: string }[]
  orgMembers: { userId: string; name: string | null }[]
  onSubmit: (input: GoalInput) => Promise<GoalFormResult>
}) {
  const [metric, setMetric] = useState<GoalMetric>('revenue_won')
  const [scopeType, setScopeType] = useState<GoalScope>('organization')
  const [teamId, setTeamId] = useState('')
  const [userId, setUserId] = useState('')
  const [targetValue, setTargetValue] = useState('')
  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setMetric(initial?.metric ?? 'revenue_won')
    setScopeType(initial?.scopeType ?? 'organization')
    setTeamId(initial?.teamId ?? '')
    setUserId(initial?.userId ?? '')
    setTargetValue(initial ? String(initial.targetValue) : '')
    setPeriodStart(initial?.periodStart ?? '')
    setPeriodEnd(initial?.periodEnd ?? '')
    setError('')
  }, [open, initial])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const target = Number(targetValue)
    if (!(target > 0)) {
      setError('Informe um valor de meta maior que zero.')
      return
    }
    if (!periodStart || !periodEnd) {
      setError('Informe as datas de início e fim do período.')
      return
    }
    if (periodEnd < periodStart) {
      setError('A data final não pode ser anterior à inicial.')
      return
    }
    if (scopeType === 'team' && !teamId) {
      setError('Selecione a equipe da meta.')
      return
    }
    if (scopeType === 'user' && !userId) {
      setError('Selecione a pessoa da meta.')
      return
    }

    setSubmitting(true)
    const result = await onSubmit({
      organizationId,
      metric,
      targetValue: target,
      periodStart,
      periodEnd,
      scopeType,
      teamId: scopeType === 'team' ? teamId : null,
      userId: scopeType === 'user' ? userId : null,
    })
    setSubmitting(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'edit' ? 'Editar meta' : 'Nova meta'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="goal-metric" className="block text-xs text-texto-suave">Métrica</label>
            <select
              id="goal-metric"
              value={metric}
              onChange={(e) => setMetric(e.target.value as GoalMetric)}
              className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            >
              {METRIC_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="goal-scope" className="block text-xs text-texto-suave">Escopo</label>
            <select
              id="goal-scope"
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value as GoalScope)}
              className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            >
              {SCOPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          {scopeType === 'team' && (
            <div>
              <label htmlFor="goal-team" className="block text-xs text-texto-suave">Equipe</label>
              <select
                id="goal-team"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
              >
                <option value="">Selecione…</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          )}

          {scopeType === 'user' && (
            <div>
              <label htmlFor="goal-user" className="block text-xs text-texto-suave">Pessoa</label>
              <select
                id="goal-user"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
              >
                <option value="">Selecione…</option>
                {orgMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>{m.name ?? m.userId}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="goal-target" className="block text-xs text-texto-suave">Valor da meta</label>
            <input
              id="goal-target"
              type="number"
              min={0}
              step="any"
              value={targetValue}
              onChange={(e) => setTargetValue(e.target.value)}
              className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label htmlFor="goal-start" className="block text-xs text-texto-suave">Início do período</label>
              <input
                id="goal-start"
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
                className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
              />
            </div>
            <div className="flex-1">
              <label htmlFor="goal-end" className="block text-xs text-texto-suave">Fim do período</label>
              <input
                id="goal-end"
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          {error && <p className="text-xs text-alerta">{error}</p>}

          <DialogFooter>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
            >
              {submitting ? 'Salvando…' : mode === 'edit' ? 'Salvar meta' : 'Criar meta'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
