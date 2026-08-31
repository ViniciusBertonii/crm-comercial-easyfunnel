import { describe, it, expect } from 'vitest'
import { bucketizeTasks, type TaskForBucketing } from '@/lib/task-buckets'

function makeTask(overrides: Partial<TaskForBucketing>): TaskForBucketing {
  return { id: 't1', due_date: null, status: 'pending', ...overrides }
}

describe('bucketizeTasks', () => {
  const now = new Date('2026-08-31T10:00:00-03:00') // segunda-feira

  it('tarefa concluída vai para "completed" independente da data', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2020-01-01', status: 'completed' })], now)
    expect(result.completed.map((t) => t.id)).toEqual(['a'])
    expect(result.overdue).toEqual([])
  })

  it('tarefa pendente sem due_date vai para "later"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: null })], now)
    expect(result.later.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente com due_date no passado vai para "overdue"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-08-30' })], now)
    expect(result.overdue.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente com due_date hoje vai para "today"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-08-31' })], now)
    expect(result.today.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente com due_date amanhã vai para "tomorrow"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-09-01' })], now)
    expect(result.tomorrow.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente dentro dos próximos 7 dias (mas não hoje/amanhã) vai para "this_week"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-09-05' })], now)
    expect(result.this_week.map((t) => t.id)).toEqual(['a'])
  })

  it('tarefa pendente além dos próximos 7 dias vai para "later"', () => {
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-09-10' })], now)
    expect(result.later.map((t) => t.id)).toEqual(['a'])
  })

  it('não confunde UTC com local perto da meia-noite (mesma classe de bug do isOverdue)', () => {
    // 22h de segunda em São Paulo — em UTC já é terça de madrugada.
    const lateEvening = new Date('2026-08-31T22:00:00-03:00')
    const result = bucketizeTasks([makeTask({ id: 'a', due_date: '2026-08-31' })], lateEvening)
    expect(result.today.map((t) => t.id)).toEqual(['a'])
    expect(result.overdue).toEqual([])
  })
})
