'use client'

export type EntityOpenTask = {
  id: string
  title: string
  type: 'call' | 'whatsapp' | 'email' | 'meeting' | 'follow_up' | 'general' | 'other'
  due_date: string | null
  due_time: string | null
}

const TYPE_LABELS: Record<EntityOpenTask['type'], string> = {
  call: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', meeting: 'Reunião',
  follow_up: 'Follow-up', general: 'Tarefa geral', other: 'Outro',
}

export function EntityTasksPanel({
  tasks, onCreateTask, onCreateActivity, onTaskClick, onCompleteTask,
}: {
  tasks: EntityOpenTask[]
  onCreateTask: () => void
  onCreateActivity: () => void
  onTaskClick: (taskId: string) => void
  onCompleteTask: (taskId: string) => void
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onCreateTask} className="rounded-md border border-linha px-2 py-1 text-xs text-texto hover:bg-superficie-2">
          + Tarefa
        </button>
        <button type="button" onClick={onCreateActivity} className="rounded-md border border-linha px-2 py-1 text-xs text-texto hover:bg-superficie-2">
          + Atividade
        </button>
      </div>
      {tasks.length === 0 ? (
        <p className="text-xs text-texto-suave">Nenhuma tarefa aberta.</p>
      ) : (
        <ul className="space-y-1">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-center justify-between gap-2 rounded-md border border-linha p-2 text-xs">
              <button type="button" onClick={() => onTaskClick(task.id)} className="text-left text-texto-forte hover:underline">
                {task.title}
                <span className="ml-1 text-texto-suave">
                  {TYPE_LABELS[task.type]}
                  {task.due_date && ` · ${task.due_date}${task.due_time ? ` ${task.due_time.slice(0, 5)}` : ''}`}
                </span>
              </button>
              <button type="button" onClick={() => onCompleteTask(task.id)} className="shrink-0 rounded-md border border-linha px-1.5 py-0.5 text-texto hover:bg-superficie-2">
                Concluir
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
