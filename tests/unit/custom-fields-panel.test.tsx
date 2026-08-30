import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'

const definitions = [
  { id: 'def-1', name: 'Orçamento', field_type: 'currency' as const, options: null, required: false },
  { id: 'def-2', name: 'Segmento', field_type: 'text' as const, options: null, required: false },
]

const values = [{ definition_id: 'def-2', value: 'Varejo' }]

describe('CustomFieldsPanel', () => {
  it('mostra o valor atual de cada campo', () => {
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={vi.fn()} />)
    expect(screen.getByLabelText('Segmento')).toHaveValue('Varejo')
  })

  it('editar um campo chama onSave com o id da definição e o novo valor', async () => {
    const onSave = vi.fn()
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={onSave} />)
    await userEvent.type(screen.getByLabelText('Segmento'), '!')
    expect(onSave).toHaveBeenCalledWith('def-2', 'Varejo!')
  })

  it('sem definições, mostra mensagem de vazio', () => {
    render(<CustomFieldsPanel definitions={[]} values={[]} onSave={vi.fn()} />)
    expect(screen.getByText(/nenhum campo personalizado configurado/i)).toBeInTheDocument()
  })
})
