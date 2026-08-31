import { describe, it, expect } from 'vitest'
import { describeActivity, type ActivityLogItem } from '@/lib/activity-log'

function item(event_type: string, payload: Record<string, unknown> = {}): ActivityLogItem {
  return { id: '1', event_type, payload, created_at: '2026-08-31T10:00:00Z' }
}

describe('describeActivity', () => {
  it('created', () => expect(describeActivity(item('created'))).toBe('Registro criado'))
  it('owner_changed', () => expect(describeActivity(item('owner_changed'))).toBe('Responsável alterado'))
  it('status_changed', () => expect(describeActivity(item('status_changed', { old_value: 'novo', new_value: 'qualificado' })))
    .toBe('Registro mudou o status de "novo" para "qualificado"'))
  it('tag_added', () => expect(describeActivity(item('tag_added'))).toBe('Tag adicionada'))
  it('tag_removed', () => expect(describeActivity(item('tag_removed'))).toBe('Tag removida'))
  it('converted', () => expect(describeActivity(item('converted'))).toBe('Convertido em contato'))
  it('field_changed', () => expect(describeActivity(item('field_changed'))).toBe('Campo atualizado'))
  it('stage_changed', () => expect(describeActivity(item('stage_changed'))).toBe('Negócio mudou de etapa'))
  it('task_created com data e horário', () => expect(describeActivity(item('task_created', { title: 'Ligar', due_date: '2026-09-01', due_time: '14:00:00' })))
    .toBe('Tarefa criada: "Ligar" — 2026-09-01 14:00'))
  it('task_created sem data', () => expect(describeActivity(item('task_created', { title: 'Ligar' }))).toBe('Tarefa criada: "Ligar"'))
  it('task_completed', () => expect(describeActivity(item('task_completed', { title: 'Ligar' }))).toBe('Tarefa concluída: "Ligar"'))
  it('activity_logged com resultado', () => expect(describeActivity(item('activity_logged', { result: 'Cliente confirmou' })))
    .toBe('Atividade registrada: Cliente confirmou'))
  it('activity_logged sem resultado', () => expect(describeActivity(item('activity_logged', {}))).toBe('Atividade registrada'))
  it('event_type desconhecido cai no default', () => expect(describeActivity(item('algo_novo'))).toBe('Atividade registrada'))
})
