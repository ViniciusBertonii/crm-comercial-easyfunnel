'use client'

import type { GoalRow, GoalProgress } from '@/server/goals'
import type { GoalMetric } from '@/lib/reports/shared'
import { TimeSeries } from '@/components/reports/charts/time-series'

const METRIC_LABELS: Record<GoalMetric, string> = {
  revenue_won: 'Receita ganha',
  deals_won: 'Negócios ganhos',
  deals_created: 'Negócios criados',
  meetings_held: 'Reuniões realizadas',
  activities_logged: 'Atividades registradas',
}

const currencyFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const integerFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

export function formatGoalValue(metric: GoalMetric, value: number): string {
  return metric === 'revenue_won' ? currencyFormatter.format(value) : integerFormatter.format(value)
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-')
  return `${day}/${month}/${year}`
}

function scopeLabel(goal: GoalRow): string {
  if (goal.scopeType === 'team') return goal.teamName ?? 'Equipe'
  if (goal.scopeType === 'user') return goal.userName ?? 'Pessoa'
  return 'Organização'
}

export function GoalCard({
  goal,
  progress,
  canManage = false,
  onEdit,
  onDelete,
  accumulativeSeries,
  children,
}: {
  goal: GoalRow
  progress: GoalProgress
  canManage?: boolean
  onEdit?: () => void
  onDelete?: () => void
  accumulativeSeries?: { label: string; value: number }[]
  children?: React.ReactNode
}) {
  const barWidth = Math.max(0, Math.min(100, progress.pct))

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-linha p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-texto-forte">{METRIC_LABELS[goal.metric]}</h2>
          <p className="text-xs text-texto-suave">{scopeLabel(goal)}</p>
        </div>
        <span
          className={
            progress.onTrack
              ? 'shrink-0 rounded-sm bg-foco px-2 py-0.5 text-xs font-medium text-destaque'
              : 'shrink-0 rounded-sm bg-alerta/10 px-2 py-0.5 text-xs font-medium text-alerta'
          }
        >
          {progress.onTrack ? 'no ritmo' : 'atrás do ritmo'}
        </span>
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between text-sm">
          <span className="font-medium text-texto-forte">
            {formatGoalValue(goal.metric, progress.current)} / {formatGoalValue(goal.metric, progress.target)}
          </span>
          <span className="text-texto-suave">{progress.pct}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-sm bg-superficie-2">
          <div
            data-testid="goal-progress-fill"
            className="h-full rounded-sm bg-destaque"
            style={{ width: `${barWidth}%` }}
          />
        </div>
      </div>

      <p className="text-xs text-texto-suave">{formatDate(goal.periodStart)} – {formatDate(goal.periodEnd)}</p>

      {accumulativeSeries && accumulativeSeries.length > 0 && (
        <TimeSeries
          data={accumulativeSeries}
          height={48}
          valueFormat={(n) => formatGoalValue(goal.metric, n)}
          ariaLabel={`Evolução acumulada de ${METRIC_LABELS[goal.metric].toLowerCase()} no período`}
        />
      )}

      {children}

      {canManage && (
        <div className="flex items-center gap-3 text-xs">
          <button type="button" onClick={onEdit} className="font-medium text-destaque hover:text-destaque/80">
            Editar
          </button>
          <button type="button" onClick={onDelete} className="text-texto-suave hover:text-alerta">
            Excluir
          </button>
        </div>
      )}
    </div>
  )
}
