import { describe, it, expect } from 'vitest'
import { AUTOMATION_TRIGGER_LABELS, AUTOMATION_ACTION_LABELS, CONDITION_OPERATOR_LABELS } from '@/lib/automation-graph'

describe('rótulos de automação', () => {
  it('tem um rótulo em português para os 9 gatilhos do catálogo', () => {
    expect(Object.keys(AUTOMATION_TRIGGER_LABELS)).toHaveLength(9)
    expect(AUTOMATION_TRIGGER_LABELS.deal_won).toBe('Negócio ganho')
    expect(AUTOMATION_TRIGGER_LABELS.deal_idle).toBe('Negócio parado')
  })

  it('tem um rótulo em português para as 9 ações do catálogo', () => {
    expect(Object.keys(AUTOMATION_ACTION_LABELS)).toHaveLength(9)
    expect(AUTOMATION_ACTION_LABELS.create_task).toBe('Criar tarefa')
    expect(AUTOMATION_ACTION_LABELS.reassign).toBe('Alterar responsável')
  })

  it('tem um rótulo em português para os 10 operadores de condição', () => {
    expect(Object.keys(CONDITION_OPERATOR_LABELS)).toHaveLength(10)
    expect(CONDITION_OPERATOR_LABELS.gt).toBe('maior que')
  })
})
