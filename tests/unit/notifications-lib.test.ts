import { describe, it, expect } from 'vitest'
import { NOTIFICATION_LABELS, unreadCount } from '@/lib/notifications'

describe('NOTIFICATION_LABELS', () => {
  it('tem rótulo em português para os quatro tipos', () => {
    expect(NOTIFICATION_LABELS.automation_alert).toBe('Alerta de automação')
    expect(NOTIFICATION_LABELS.automation_failed).toBe('Falha em automação')
    expect(NOTIFICATION_LABELS.task_due).toBe('Tarefa vencendo')
    expect(NOTIFICATION_LABELS.assigned_to_record).toBe('Você foi atribuído')
  })
})

describe('unreadCount', () => {
  it('conta só as não lidas', () => {
    const list = [{ is_read: false }, { is_read: true }, { is_read: false }]
    expect(unreadCount(list)).toBe(2)
  })

  it('lista vazia devolve zero', () => {
    expect(unreadCount([])).toBe(0)
  })
})
