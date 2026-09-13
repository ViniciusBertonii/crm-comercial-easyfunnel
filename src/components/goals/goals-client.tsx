'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createGoal, updateGoal, deleteGoal } from '@/server/goals.actions'
import type { GoalInput, GoalRow, GoalProgress } from '@/server/goals'
import type { ReportRole } from '@/lib/reports/shared'
import { GoalCard } from '@/components/goals/goal-card'
import { GoalFormDialog, type GoalFormResult } from '@/components/goals/goal-form-dialog'

export type GoalWithProgress = { goal: GoalRow; progress: GoalProgress }

type DialogState = { mode: 'create' } | { mode: 'edit'; goal: GoalRow } | null

export function GoalsClient({
  organizationId,
  role,
  goals,
  teams,
  orgMembers,
  openNew = false,
}: {
  organizationId: string
  role: ReportRole
  goals: GoalWithProgress[]
  teams: { id: string; name: string }[]
  orgMembers: { userId: string; name: string | null }[]
  openNew?: boolean
}) {
  const router = useRouter()
  const canManage = role === 'admin' || role === 'gestor'
  const [dialog, setDialog] = useState<DialogState>(openNew && canManage ? { mode: 'create' } : null)
  const [actionError, setActionError] = useState('')

  useEffect(() => {
    if (openNew && typeof window !== 'undefined') {
      window.history.replaceState(null, '', '/goals')
    }
  }, [openNew])

  async function handleSubmit(input: GoalInput): Promise<GoalFormResult> {
    const result =
      dialog?.mode === 'edit' ? await updateGoal(dialog.goal.id, input) : await createGoal(input)
    if (!result.ok) return { ok: false, message: result.message }
    setActionError('')
    router.refresh()
    return { ok: true }
  }

  async function handleDelete(goal: GoalRow) {
    if (!window.confirm('Excluir esta meta? Esta ação não pode ser desfeita.')) return
    const result = await deleteGoal(goal.id)
    if (!result.ok) {
      setActionError(result.message)
      return
    }
    setActionError('')
    router.refresh()
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-texto-forte">Metas</h1>
          <p className="text-sm text-texto-suave">
            Acompanhe o progresso e o ritmo das metas comerciais da equipe.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setDialog({ mode: 'create' })}
            className="shrink-0 rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90"
          >
            Nova meta
          </button>
        )}
      </div>

      {actionError && <p className="text-xs text-alerta">{actionError}</p>}

      {goals.length === 0 ? (
        <p className="rounded-lg border border-dashed border-linha p-6 text-sm text-texto-suave">
          Nenhuma meta cadastrada ainda.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {goals.map(({ goal, progress }) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              progress={progress}
              accumulativeSeries={progress.series}
              canManage={canManage}
              onEdit={() => setDialog({ mode: 'edit', goal })}
              onDelete={() => handleDelete(goal)}
            />
          ))}
        </div>
      )}

      {canManage && (
        <GoalFormDialog
          open={dialog !== null}
          onOpenChange={(open) => { if (!open) setDialog(null) }}
          organizationId={organizationId}
          mode={dialog?.mode === 'edit' ? 'edit' : 'create'}
          initial={dialog?.mode === 'edit' ? dialog.goal : null}
          teams={teams}
          orgMembers={orgMembers}
          onSubmit={handleSubmit}
        />
      )}
    </div>
  )
}
