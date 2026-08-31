import { HomeCard } from './home-card'
import type { HomeTaskItem } from '@/server/home'

const TYPE_LABELS: Record<HomeTaskItem['type'], string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião', follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}

function TaskRow({ task }: { task: HomeTaskItem }) {
  return (
    <li className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-gray-800">{task.title}{task.relatedLabel ? ` — ${task.relatedLabel}` : ''}</span>
      <span className="text-xs text-gray-400">{TYPE_LABELS[task.type]}</span>
    </li>
  )
}

export function TodayTasksCard({
  tasks,
}: {
  tasks: { overdue: HomeTaskItem[]; today: HomeTaskItem[]; upcoming: HomeTaskItem[] }
}) {
  const isEmpty = tasks.overdue.length === 0 && tasks.today.length === 0 && tasks.upcoming.length === 0

  return (
    <HomeCard title="Minhas tarefas de hoje" viewAllHref="/tasks">
      {isEmpty ? (
        <p className="text-sm text-gray-500">Nenhuma tarefa por aqui. Bom trabalho! 🎉</p>
      ) : (
        <div className="space-y-3">
          {tasks.overdue.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-danger-600">Atrasadas</p>
              <ul className="divide-y divide-gray-100">{tasks.overdue.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
            </div>
          )}
          {tasks.today.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-gray-500">Hoje</p>
              <ul className="divide-y divide-gray-100">{tasks.today.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
            </div>
          )}
          {tasks.upcoming.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-gray-500">Próximas</p>
              <ul className="divide-y divide-gray-100">{tasks.upcoming.map((t) => <TaskRow key={t.id} task={t} />)}</ul>
            </div>
          )}
        </div>
      )}
    </HomeCard>
  )
}
