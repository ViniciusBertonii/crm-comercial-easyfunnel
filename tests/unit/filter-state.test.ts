import { describe, it, expect } from 'vitest'
import { encodeFilterState, decodeFilterState, type FilterState } from '@/lib/filter-state'

describe('encodeFilterState / decodeFilterState', () => {
  it('faz round-trip de um estado de filtro', () => {
    const state: FilterState = {
      combinator: 'and',
      conditions: [{ field: 'temperature', operator: 'eq', value: 'quente' }],
    }
    const encoded = encodeFilterState(state)
    expect(decodeFilterState(encoded)).toEqual(state)
  })

  it('retorna null para uma string inválida em vez de lançar erro', () => {
    expect(decodeFilterState('%%% não é json válido %%%')).toBeNull()
  })

  it('retorna null para undefined', () => {
    expect(decodeFilterState(undefined)).toBeNull()
  })
})
