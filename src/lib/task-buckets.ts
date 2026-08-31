import { getLocalDateISO } from './dates'

export type TaskBucket = 'overdue' | 'today' | 'tomorrow' | 'this_week' | 'later' | 'completed'

export type TaskForBucketing = {
  id: string
  due_date: string | null
  status: 'pending' | 'completed'
}

function addDays(dateISO: string, days: number): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  const date = new Date(year, month - 1, day + days)
  return getLocalDateISO(date)
}

export function bucketizeTasks<T extends TaskForBucketing>(tasks: T[], now: Date = new Date()): Record<TaskBucket, T[]> {
  const result: Record<TaskBucket, T[]> = { overdue: [], today: [], tomorrow: [], this_week: [], later: [], completed: [] }
  const today = getLocalDateISO(now)
  const tomorrow = addDays(today, 1)
  const weekLimit = addDays(today, 7)

  for (const task of tasks) {
    if (task.status === 'completed') {
      result.completed.push(task)
      continue
    }

    if (!task.due_date) {
      result.later.push(task)
      continue
    }

    const dueDate = task.due_date.slice(0, 10)
    if (dueDate < today) {
      result.overdue.push(task)
    } else if (dueDate === today) {
      result.today.push(task)
    } else if (dueDate === tomorrow) {
      result.tomorrow.push(task)
    } else if (dueDate <= weekLimit) {
      result.this_week.push(task)
    } else {
      result.later.push(task)
    }
  }

  return result
}
