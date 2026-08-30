import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FilterBuilder, type FilterableField } from '@/components/entity-table/filter-builder'

const fields: FilterableField[] = [
  { key: 'name', label: 'Nome', type: 'text' },
  { key: 'temperature', label: 'Temperatura', type: 'select', options: [
    { value: 'frio', label: 'Frio' }, { value: 'quente', label: 'Quente' },
  ] },
]

describe('FilterBuilder', () => {
  it('adiciona uma condição e chama onChange com o novo estado', async () => {
    const onChange = vi.fn()
    render(<FilterBuilder fields={fields} value={{ combinator: 'and', conditions: [] }} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: /adicionar condição/i }))
    expect(onChange).toHaveBeenCalledWith({
      combinator: 'and',
      conditions: [{ field: 'name', operator: 'eq', value: '' }],
    })
  })

  it('remove uma condição existente', async () => {
    const onChange = vi.fn()
    render(
      <FilterBuilder
        fields={fields}
        value={{ combinator: 'and', conditions: [{ field: 'name', operator: 'eq', value: 'Ana' }] }}
        onChange={onChange}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /remover condição/i }))
    expect(onChange).toHaveBeenCalledWith({ combinator: 'and', conditions: [] })
  })

  it('trocar o combinador chama onChange', async () => {
    const onChange = vi.fn()
    render(<FilterBuilder fields={fields} value={{ combinator: 'and', conditions: [] }} onChange={onChange} />)
    await userEvent.selectOptions(screen.getByLabelText(/combinar condições/i), 'or')
    expect(onChange).toHaveBeenCalledWith({ combinator: 'or', conditions: [] })
  })
})
