import { describe, it, expect } from 'vitest'
import { encodeFilterState, decodeFilterState, applyFilterToQuery, type FilterState } from '@/lib/filter-state'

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

/**
 * Query falsa que registra o que `applyFilterToQuery` chamou, para conferir tanto o caminho
 * `and` (métodos `.eq()/.ilike()/...`) quanto o caminho `or` (uma única string interpolada).
 */
function fakeQuery() {
  const calls: { method: string; args: unknown[] }[] = []
  const query: Record<string, unknown> = {}
  for (const method of ['eq', 'neq', 'gt', 'lt', 'ilike', 'or']) {
    query[method] = (...args: unknown[]) => { calls.push({ method, args }); return query }
  }
  return { query, calls }
}

const ALLOWED = ['name', 'email', 'status']

describe('applyFilterToQuery — allowlist de campos', () => {
  it('aplica condições cujo campo está na allowlist (combinador and)', () => {
    const { query, calls } = fakeQuery()
    applyFilterToQuery(query as never, { combinator: 'and', conditions: [
      { field: 'name', operator: 'contains', value: 'Maria' },
    ] }, ALLOWED)
    expect(calls).toEqual([{ method: 'ilike', args: ['name', '%Maria%'] }])
  })

  it('descarta condição com campo fora da allowlist (combinador and)', () => {
    const { query, calls } = fakeQuery()
    applyFilterToQuery(query as never, { combinator: 'and', conditions: [
      { field: 'organization_id', operator: 'eq', value: 'outra-org' },
      { field: 'name', operator: 'eq', value: 'Maria' },
    ] }, ALLOWED)
    expect(calls).toEqual([{ method: 'eq', args: ['name', 'Maria'] }])
  })

  it('descarta condição com campo fora da allowlist (combinador or) — nome de campo não é interpolado', () => {
    const { query, calls } = fakeQuery()
    applyFilterToQuery(query as never, { combinator: 'or', conditions: [
      { field: 'id.neq.0,organization_id', operator: 'eq', value: 'x' },
      { field: 'email', operator: 'eq', value: 'a@b.c' },
    ] }, ALLOWED)
    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe('or')
    expect(calls[0].args[0]).toBe('email.eq."a@b.c"')
    expect(calls[0].args[0]).not.toContain('organization_id')
  })

  it('se nenhuma condição sobrevive à allowlist, a query sai intacta', () => {
    const { query, calls } = fakeQuery()
    applyFilterToQuery(query as never, { combinator: 'or', conditions: [
      { field: 'password_hash', operator: 'eq', value: 'x' },
    ] }, ALLOWED)
    expect(calls).toEqual([])
  })

  it('estado nulo não toca na query', () => {
    const { query, calls } = fakeQuery()
    applyFilterToQuery(query as never, null, ALLOWED)
    expect(calls).toEqual([])
  })
})
