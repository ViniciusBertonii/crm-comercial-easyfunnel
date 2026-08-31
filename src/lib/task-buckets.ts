import { getLocalDateISO, addLocalDays } from './dates'

export type TaskBucket = 'overdue' | 'today' | 'tomorrow' | 'this_week' | 'later' | 'completed'

export type TaskForBucketing = {
  id: string
  due_date: string | null
  status: 'pending' | 'completed'
}

export function bucketizeTasks<T extends TaskForBucketing>(tasks: T[], now: Date = new Date()): Record<TaskBucket, T[]> {
  const result: Record<TaskBucket, T[]> = { overdue: [], today: [], tomorrow: [], this_week: [], later: [], completed: [] }
  const today = getLocalDateISO(now)
  const tomorrow = addLocalDays(today, 1)
  const weekLimit = addLocalDays(today, 7)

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
