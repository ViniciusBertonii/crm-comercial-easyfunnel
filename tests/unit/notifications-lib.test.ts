import { describe, it, expect } from 'vitest'
import { NOTIFICATION_LABELS, unreadCount, resolveNotificationHref } from '@/lib/notifications'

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

describe('resolveNotificationHref', () => {
  it('linka pro registro quando link_record_type/id estão presentes', () => {
    expect(resolveNotificationHref({ type: 'automation_alert', link_record_type: 'deal', link_record_id: 'd1' })).toBe('/deals/d1')
    expect(resolveNotificationHref({ type: 'automation_alert', link_record_type: 'lead', link_record_id: 'l1' })).toBe('/leads/l1')
  })

  it('linka pra /tasks quando é task_due sem link_record_type', () => {
    expect(resolveNotificationHref({ type: 'task_due', link_record_type: null, link_record_id: null })).toBe('/tasks')
  })

  it('sem link_record_type nem task_due, não linka', () => {
    expect(resolveNotificationHref({ type: 'automation_failed', link_record_type: null, link_record_id: null })).toBeNull()
  })
})
