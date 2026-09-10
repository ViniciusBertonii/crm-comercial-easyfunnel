import { describe, it, expect } from 'vitest'
import { validateSteps } from '@/lib/automations/steps'

const acao = (id: string) => ({
  id, order: 0, type: 'add_tag' as const, name: 'Etiquetar',
  attributes: { tagId: '11111111-1111-1111-1111-111111111111' },
})

describe('validateSteps', () => {
  it('aceita uma lista linear de ações', () => {
    const r = validateSteps([acao('a1')])
    expect(r.valid).toBe(true)
  })

  it('aceita um se/então com caminhos aninhados', () => {
    const r = validateSteps([
      {
        id: 'c1', order: 0, type: 'if_else', name: 'Valor',
        paths: [
          { id: 'p1', label: 'Alto', conditions: [{ field: 'record.value', operator: 'gt', value: 5000 }], steps: [acao('a1')] },
          { id: 'p2', label: 'Senão', conditions: [], steps: [] },
        ],
      },
    ])
    expect(r.valid).toBe(true)
  })

  it('recusa id duplicado, mesmo em caminhos diferentes', () => {
    const r = validateSteps([
      {
        id: 'c1', order: 0, type: 'if_else', name: 'Valor',
        paths: [
          { id: 'p1', label: 'A', conditions: [], steps: [acao('repetido')] },
          { id: 'p2', label: 'Senão', conditions: [], steps: [acao('repetido')] },
        ],
      },
    ])
    expect(r.valid).toBe(false)
    if (!r.valid) expect(r.errors.join(' ')).toContain('repetido')
  })

  it('recusa aninhamento acima do limite', () => {
    let atual: unknown = [acao('folha')]
    for (let i = 0; i < 6; i++) {
      atual = [{ id: `c${i}`, order: 0, type: 'if_else', name: 'N',
        paths: [{ id: `p${i}`, label: 'A', conditions: [], steps: atual }, { id: `q${i}`, label: 'Senão', conditions: [], steps: [] }] }]
    }
    const r = validateSteps(atual)
    expect(r.valid).toBe(false)
  })

  it('recusa espera com unidade desconhecida', () => {
    const r = validateSteps([{ id: 'w1', order: 0, type: 'wait', name: 'Esperar', attributes: { mode: 'duration', value: 2, unit: 'seculos' } }])
    expect(r.valid).toBe(false)
  })

  it('recusa passo de tipo inexistente', () => {
    const r = validateSteps([{ id: 'x1', order: 0, type: 'enviar_foguete', name: 'X', attributes: {} }])
    expect(r.valid).toBe(false)
  })

  it('recusa businessWindow que cruza a meia-noite (start >= end)', () => {
    const r = validateSteps([{
      id: 'w1', order: 0, type: 'wait', name: 'Esperar',
      attributes: { mode: 'duration', value: 1, unit: 'hours' },
      businessWindow: { weekdays: [1, 2, 3, 4, 5], start: '22:00', end: '06:00' },
    }])
    expect(r.valid).toBe(false)
  })

  it('recusa businessWindow com start igual a end', () => {
    const r = validateSteps([{
      id: 'w1', order: 0, type: 'wait', name: 'Esperar',
      attributes: { mode: 'duration', value: 1, unit: 'hours' },
      businessWindow: { weekdays: [1, 2, 3, 4, 5], start: '09:00', end: '09:00' },
    }])
    expect(r.valid).toBe(false)
  })
})
