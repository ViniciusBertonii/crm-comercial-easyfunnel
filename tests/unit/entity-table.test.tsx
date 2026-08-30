// tests/unit/entity-table.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EntityTable, type ColumnConfig, type ColumnState } from '@/components/entity-table/entity-table'

const columns: ColumnConfig[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'phone', label: 'Telefone' },
]

const rows = [
  { id: '1', name: 'Ana Silva', email: 'ana@teste.local', phone: '11999990001' },
  { id: '2', name: 'Bruno Costa', email: 'bruno@teste.local', phone: '11999990002' },
]

function defaultColumnState(): ColumnState {
  return { visible: ['name', 'email', 'phone'], order: ['name', 'email', 'phone'], widths: {} }
}

describe('EntityTable', () => {
  it('renderiza as linhas com as colunas visíveis, na ordem configurada', () => {
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
      />
    )

    expect(screen.getByText('Ana Silva')).toBeInTheDocument()
    expect(screen.getByText('bruno@teste.local')).toBeInTheDocument()
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['', 'Nome', 'E-mail', 'Telefone'])
  })

  it('clicar num cabeçalho ordenável chama onSortChange', async () => {
    const onSortChange = vi.fn()
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={onSortChange}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Nome' }))
    expect(onSortChange).toHaveBeenCalledWith({ field: 'name', direction: 'asc' })
  })

  it('selecionar uma linha chama onSelectionChange com o id', async () => {
    const onSelectionChange = vi.fn()
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={onSelectionChange}
      />
    )

    await userEvent.click(screen.getByRole('checkbox', { name: /selecionar ana silva/i }))
    expect(onSelectionChange).toHaveBeenCalledWith(['1'])
  })

  it('coluna oculta no columnState não aparece', () => {
    render(
      <EntityTable
        columns={columns}
        columnState={{ visible: ['name'], order: ['name', 'email', 'phone'], widths: {} }}
        onColumnStateChange={vi.fn()}
        rows={rows}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
      />
    )
    expect(screen.queryByText('E-mail')).not.toBeInTheDocument()
  })

  it('sem linhas, mostra o empty state fornecido', () => {
    render(
      <EntityTable
        columns={columns}
        columnState={defaultColumnState()}
        onColumnStateChange={vi.fn()}
        rows={[]}
        getRowId={(row) => row.id as string}
        sort={null}
        onSortChange={vi.fn()}
        selectedIds={[]}
        onSelectionChange={vi.fn()}
        emptyState={<p>Nada por aqui ainda.</p>}
      />
    )
    expect(screen.getByText('Nada por aqui ainda.')).toBeInTheDocument()
  })
})
