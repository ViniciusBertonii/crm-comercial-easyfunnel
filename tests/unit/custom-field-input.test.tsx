import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CustomFieldInput, type CustomFieldDefinitionLike } from '@/components/custom-fields/custom-field-input'

function def(overrides: Partial<CustomFieldDefinitionLike>): CustomFieldDefinitionLike {
  return { name: 'Campo', field_type: 'text', options: null, required: false, ...overrides }
}

describe('CustomFieldInput', () => {
  it('tipo text: digitar chama onChange com string', async () => {
    const onChange = vi.fn()
    render(<CustomFieldInput definition={def({ field_type: 'text' })} value="" onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Campo'), 'a')
    expect(onChange).toHaveBeenCalledWith('a')
  })

  it('tipo number: digitar chama onChange com número', async () => {
    const onChange = vi.fn()
    render(<CustomFieldInput definition={def({ field_type: 'number' })} value={null} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Campo'), '5')
    expect(onChange).toHaveBeenCalledWith(5)
  })

  it('tipo checkbox: marcar chama onChange com true', async () => {
    const onChange = vi.fn()
    render(<CustomFieldInput definition={def({ field_type: 'checkbox' })} value={false} onChange={onChange} />)
    await userEvent.click(screen.getByLabelText('Campo'))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('tipo select: escolher opção chama onChange com o valor', async () => {
    const onChange = vi.fn()
    render(
      <CustomFieldInput
        definition={def({ field_type: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] })}
        value=""
        onChange={onChange}
      />
    )
    await userEvent.selectOptions(screen.getByLabelText('Campo'), 'b')
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('tipo multiselect: marcar uma opção adiciona ao array', async () => {
    const onChange = vi.fn()
    render(
      <CustomFieldInput
        definition={def({ field_type: 'multiselect', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] })}
        value={['a']}
        onChange={onChange}
      />
    )
    await userEvent.click(screen.getByLabelText('B'))
    expect(onChange).toHaveBeenCalledWith(['a', 'b'])
  })
})
