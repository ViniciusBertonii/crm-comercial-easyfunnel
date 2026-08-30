import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BulkActionBar } from '@/components/entity-table/bulk-action-bar'

const owners = [{ id: 'u1', name: 'Ana' }, { id: 'u2', name: 'Bruno' }]
const tags = [{ id: 't1', name: 'Quente', color: '#b45309' }]

describe('BulkActionBar', () => {
  it('mostra a quantidade selecionada', () => {
    render(
      <BulkActionBar
        count={3} owners={owners} tags={tags}
        onUpdateOwner={vi.fn()} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={vi.fn()} onClearSelection={vi.fn()}
      />
    )
    expect(screen.getByText(/3 selecionados/i)).toBeInTheDocument()
  })

  it('trocar o responsável chama onUpdateOwner', async () => {
    const onUpdateOwner = vi.fn()
    render(
      <BulkActionBar
        count={2} owners={owners} tags={tags}
        onUpdateOwner={onUpdateOwner} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={vi.fn()} onClearSelection={vi.fn()}
      />
    )
    await userEvent.selectOptions(screen.getByLabelText(/trocar responsável/i), 'u2')
    expect(onUpdateOwner).toHaveBeenCalledWith('u2')
  })

  it('excluir pede confirmação antes de chamar onDelete', async () => {
    const onDelete = vi.fn()
    render(
      <BulkActionBar
        count={2} owners={owners} tags={tags}
        onUpdateOwner={vi.fn()} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={onDelete} onClearSelection={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /excluir/i }))
    expect(onDelete).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: /confirmar exclusão/i }))
    expect(onDelete).toHaveBeenCalled()
  })

  it('limpar seleção chama onClearSelection', async () => {
    const onClearSelection = vi.fn()
    render(
      <BulkActionBar
        count={2} owners={owners} tags={tags}
        onUpdateOwner={vi.fn()} onAddTag={vi.fn()} onRemoveTag={vi.fn()} onDelete={vi.fn()} onClearSelection={onClearSelection}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /limpar seleção/i }))
    expect(onClearSelection).toHaveBeenCalled()
  })
})
