export type NotificationType = 'automation_alert' | 'automation_failed' | 'task_due' | 'assigned_to_record'

export const NOTIFICATION_LABELS: Record<NotificationType, string> = {
  automation_alert: 'Alerta de automação',
  automation_failed: 'Falha em automação',
  task_due: 'Tarefa vencendo',
  assigned_to_record: 'Você foi atribuído',
}

export function unreadCount(list: { is_read: boolean }[]): number {
  return list.filter((n) => !n.is_read).length
}

type NotificationLinkType = 'lead' | 'contact' | 'company' | 'deal'

const RECORD_ROUTE_BY_TYPE: Record<NotificationLinkType, string> = {
  lead: '/leads', contact: '/contacts', company: '/companies', deal: '/deals',
}

export function resolveNotificationHref(
  n: { type: string; link_record_type: string | null; link_record_id: string | null },
): string | null {
  if (n.link_record_type && n.link_record_id) {
    return `${RECORD_ROUTE_BY_TYPE[n.link_record_type as NotificationLinkType]}/${n.link_record_id}`
  }
  if (n.type === 'task_due') return '/tasks'
  return null
}
