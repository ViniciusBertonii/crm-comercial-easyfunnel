import { describe, it, expect } from 'vitest'
import { tableForEntity, tagJunctionForEntity, tagColumnForEntity } from '@/server/entity-tables'

describe('entity-tables', () => {
  it('mapeia cada tipo de entidade para a tabela certa', () => {
    expect(tableForEntity('lead')).toBe('leads')
    expect(tableForEntity('contact')).toBe('contacts')
    expect(tableForEntity('company')).toBe('companies')
    expect(tableForEntity('deal')).toBe('deals')
  })

  it('mapeia cada tipo de entidade para a tabela de junção de tags certa', () => {
    expect(tagJunctionForEntity('lead')).toBe('lead_tags')
    expect(tagJunctionForEntity('contact')).toBe('contact_tags')
    expect(tagJunctionForEntity('company')).toBe('company_tags')
    expect(tagJunctionForEntity('deal')).toBe('deal_tags')
  })

  it('mapeia cada tipo de entidade para a coluna de FK certa na junção de tags', () => {
    expect(tagColumnForEntity('lead')).toBe('lead_id')
    expect(tagColumnForEntity('contact')).toBe('contact_id')
    expect(tagColumnForEntity('company')).toBe('company_id')
    expect(tagColumnForEntity('deal')).toBe('deal_id')
  })
})
