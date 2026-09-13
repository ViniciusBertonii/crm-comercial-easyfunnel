import { HomeCard } from './home-card'
import type { HomeTaskItem } from '@/server/home'

const TYPE_LABELS: Record<HomeTaskItem['type'], string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião', follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}

function TaskRow({ task }: { task: HomeTaskItem }) {
  return (
    <li className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-texto-forte">{task.title}{task.relatedLabel ? ` — ${task.relatedLabel}` : ''}</span>
      <span className="text-xs text-texto-suave">{TYPE_LABELS[task.type]}</span>
    </li>
  )
}

function TaskGroup({ label, labelClassName, items, total }: { label: string; labelClassName: string; items: HomeTaskItem[]; total: number }) {
  if (items.length === 0) return null
  const remaining = total - items.length
  return (
    <div>
      <p className={`mb-1 text-xs font-medium ${labelClassName}`}>{label}</p>
      <ul className="divide-y divide-linha">{items.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
      {remaining > 0 && <p className="mt-1 text-xs text-texto-suave">+{remaining} tarefa{remaining > 1 ? 's' : ''}</p>}
    </div>
  )
}

export function TodayTasksCard({
  tasks,
}: {
  tasks: { overdue: HomeTaskItem[]; today: HomeTaskItem[]; upcoming: HomeTaskItem[]; overdueTotal?: number; todayTotal?: number; upcomingTotal?: number }
}) {
  const isEmpty = tasks.overdue.length === 0 && tasks.today.length === 0 && tasks.upcoming.length === 0

  return (
    <HomeCard title="Minhas tarefas de hoje" viewAllHref="/tasks">
      {isEmpty ? (
        <p className="text-sm text-texto-suave">Nenhuma tarefa por aqui. Bom trabalho! 🎉</p>
      ) : (
        <div className="space-y-3">
          <TaskGroup label="Atrasadas" labelClassName="text-alerta" items={tasks.overdue} total={tasks.overdueTotal ?? tasks.overdue.length} />
          <TaskGroup label="Hoje" labelClassName="text-texto-suave" items={tasks.today} total={tasks.todayTotal ?? tasks.today.length} />
          <TaskGroup label="Próximas" labelClassName="text-texto-suave" items={tasks.upcoming} total={tasks.upcomingTotal ?? tasks.upcoming.length} />
        </div>
      )}
    </HomeCard>
  )
}
