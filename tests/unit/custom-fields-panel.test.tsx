import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CustomFieldsPanel } from '@/components/custom-fields/custom-fields-panel'

const definitions = [
  { id: 'def-1', name: 'Orçamento', field_type: 'currency' as const, options: null, required: false },
  { id: 'def-2', name: 'Segmento', field_type: 'text' as const, options: null, required: false },
]

const values = [{ definition_id: 'def-2', value: 'Varejo' }]

describe('CustomFieldsPanel', () => {
  it('mostra o valor atual de cada campo', () => {
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={vi.fn()} onCreateDefinition={vi.fn()} />)
    expect(screen.getByLabelText('Segmento')).toHaveValue('Varejo')
  })

  it('editar um campo chama onSave com o id da definição e o novo valor, ao sair do campo', async () => {
    const onSave = vi.fn()
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={onSave} onCreateDefinition={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Segmento'), '!')
    await userEvent.tab()
    expect(onSave).toHaveBeenCalledWith('def-2', 'Varejo!')
  })

  it('sem definições, mostra mensagem de vazio', () => {
    render(<CustomFieldsPanel definitions={[]} values={[]} onSave={vi.fn()} onCreateDefinition={vi.fn()} />)
    expect(screen.getByText(/nenhum campo personalizado configurado/i)).toBeInTheDocument()
  })
})

describe('CustomFieldsPanel — gravação ao sair do campo', () => {
  it('digitar não grava a cada tecla: onSave só é chamado uma vez, no blur', async () => {
    const onSave = vi.fn()
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={onSave} onCreateDefinition={vi.fn()} onDelete={vi.fn()} />)

    await userEvent.type(screen.getByLabelText('Segmento'), 'abc')
    expect(onSave).not.toHaveBeenCalled()

    await userEvent.tab()
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenCalledWith('def-2', 'Varejoabc')
  })

  it('sair do campo sem alterar nada não grava', async () => {
    const onSave = vi.fn()
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={onSave} onCreateDefinition={vi.fn()} onDelete={vi.fn()} />)

    await userEvent.click(screen.getByLabelText('Segmento'))
    await userEvent.tab()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('limpar um campo numérico chama onDelete em vez de gravar null', async () => {
    const onSave = vi.fn()
    const onDelete = vi.fn()
    render(
      <CustomFieldsPanel
        definitions={definitions}
        values={[{ definition_id: 'def-1', value: 1500 }]}
        onSave={onSave} onCreateDefinition={vi.fn()} onDelete={onDelete}
      />
    )

    await userEvent.clear(screen.getByLabelText('Orçamento'))
    await userEvent.tab()

    expect(onDelete).toHaveBeenCalledWith('def-1')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('campos de escolha (checkbox) gravam na hora, sem depender do blur', async () => {
    const onSave = vi.fn()
    const checkboxDef = [{ id: 'def-3', name: 'Ativo', field_type: 'checkbox' as const, options: null, required: false }]
    render(<CustomFieldsPanel definitions={checkboxDef} values={[]} onSave={onSave} onCreateDefinition={vi.fn()} onDelete={vi.fn()} />)

    await userEvent.click(screen.getByLabelText('Ativo'))
    expect(onSave).toHaveBeenCalledWith('def-3', true)
  })
})

describe('CustomFieldsPanel — criação de definição', () => {
  it('mostra o botão de adicionar campo mesmo sem nenhuma definição', () => {
    render(<CustomFieldsPanel definitions={[]} values={[]} onSave={vi.fn()} onCreateDefinition={vi.fn()} />)
    expect(screen.getByRole('button', { name: /adicionar campo/i })).toBeInTheDocument()
  })

  it('criar um campo de texto chama onCreateDefinition com nome e tipo', async () => {
    const onCreateDefinition = vi.fn().mockResolvedValue(undefined)
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={vi.fn()} onCreateDefinition={onCreateDefinition} />)

    await userEvent.click(screen.getByRole('button', { name: /adicionar campo/i }))
    await userEvent.type(screen.getByLabelText('Nome do campo'), 'Site')
    await userEvent.selectOptions(screen.getByLabelText('Tipo do campo'), 'url')
    await userEvent.click(screen.getByRole('button', { name: /^criar campo$/i }))

    await waitFor(() => expect(onCreateDefinition).toHaveBeenCalledWith({ name: 'Site', field_type: 'url' }))
  })

  it('campo do tipo select pede as opções e as envia como {value,label}', async () => {
    const onCreateDefinition = vi.fn().mockResolvedValue(undefined)
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={vi.fn()} onCreateDefinition={onCreateDefinition} />)

    await userEvent.click(screen.getByRole('button', { name: /adicionar campo/i }))
    await userEvent.type(screen.getByLabelText('Nome do campo'), 'Porte')
    await userEvent.selectOptions(screen.getByLabelText('Tipo do campo'), 'select')
    await userEvent.type(screen.getByLabelText('Opções (separadas por vírgula)'), 'Pequeno, Médio , Grande,')
    await userEvent.click(screen.getByRole('button', { name: /^criar campo$/i }))

    await waitFor(() => expect(onCreateDefinition).toHaveBeenCalledWith({
      name: 'Porte',
      field_type: 'select',
      options: [
        { value: 'Pequeno', label: 'Pequeno' },
        { value: 'Médio', label: 'Médio' },
        { value: 'Grande', label: 'Grande' },
      ],
    }))
  })

  it('tipos que não são select/multiselect não mostram o campo de opções', async () => {
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={vi.fn()} onCreateDefinition={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /adicionar campo/i }))
    expect(screen.queryByLabelText('Opções (separadas por vírgula)')).not.toBeInTheDocument()
  })

  it('não envia quando o nome está vazio', async () => {
    const onCreateDefinition = vi.fn()
    render(<CustomFieldsPanel definitions={definitions} values={values} onSave={vi.fn()} onCreateDefinition={onCreateDefinition} />)
    await userEvent.click(screen.getByRole('button', { name: /adicionar campo/i }))
    await userEvent.click(screen.getByRole('button', { name: /^criar campo$/i }))
    expect(onCreateDefinition).not.toHaveBeenCalled()
  })
})
