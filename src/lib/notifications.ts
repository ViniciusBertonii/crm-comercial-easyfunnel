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
