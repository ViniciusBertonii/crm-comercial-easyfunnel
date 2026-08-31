export type ActivityLogItem = { id: string; event_type: string; payload: Record<string, unknown>; created_at: string }

export function describeActivity(item: ActivityLogItem): string {
  switch (item.event_type) {
    case 'created': return 'Registro criado'
    case 'owner_changed': return 'Responsável alterado'
    case 'status_changed': return `Registro mudou o status de "${item.payload.old_value}" para "${item.payload.new_value}"`
    case 'tag_added': return 'Tag adicionada'
    case 'tag_removed': return 'Tag removida'
    case 'converted': return 'Convertido em contato'
    case 'field_changed': return 'Campo atualizado'
    case 'stage_changed': return 'Negócio mudou de etapa'
    case 'task_created': {
      const due = item.payload.due_date ? ` — ${item.payload.due_date}${item.payload.due_time ? ` ${String(item.payload.due_time).slice(0, 5)}` : ''}` : ''
      return `Tarefa criada: "${item.payload.title}"${due}`
    }
    case 'task_completed': return `Tarefa concluída: "${item.payload.title}"`
    case 'activity_logged': return item.payload.result ? `Atividade registrada: ${item.payload.result}` : 'Atividade registrada'
    default: return 'Atividade registrada'
  }
}
