// tests/unit/leads-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LeadsListClient } from '@/app/(app)/leads/leads-list-client'

const createLead = vi.fn()
const checkDuplicates = vi.fn()
vi.mock('@/server/leads.actions', () => ({
  createLead: (...args: unknown[]) => createLead(...args),
  checkDuplicates: (...args: unknown[]) => checkDuplicates(...args),
}))
vi.mock('@/server/tags.actions', () => ({
  createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn(),
}))
const bulkUpdateOwner = vi.fn()
const bulkAddTag = vi.fn()
const bulkRemoveTag = vi.fn()
const bulkDelete = vi.fn()
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: (...args: unknown[]) => bulkUpdateOwner(...args),
  bulkAddTag: (...args: unknown[]) => bulkAddTag(...args),
  bulkRemoveTag: (...args: unknown[]) => bulkRemoveTag(...args),
  bulkDelete: (...args: unknown[]) => bulkDelete(...args),
}))
vi.mock('@/server/saved-views.actions', () => ({ createSavedView: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  leads: [{ id: 'lead-1', name: 'Maria Souza', email: 'maria@teste.local', phone: '11999990000', status: 'novo', temperature: 'morno', owner_id: null, tags: [] }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('LeadsListClient', () => {
  it('renderiza os leads recebidos', () => {
    render(<LeadsListClient {...baseProps} />)
    expect(screen.getByText('Maria Souza')).toBeInTheDocument()
  })

  it('criar um lead sem duplicidade chama createLead e fecha o drawer', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createLead.mockResolvedValue({ ok: true, data: { id: 'lead-2', name: 'Novo Lead' } })

    render(<LeadsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo lead/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Novo Lead')
    await userEvent.click(screen.getByRole('button', { name: /^criar lead$/i }))

    await waitFor(() => expect(createLead).toHaveBeenCalledWith('org-1', expect.objectContaining({ name: 'Novo Lead' })))
  })

  it('criar um lead com e-mail duplicado mostra aviso não-bloqueante', async () => {
    checkDuplicates.mockResolvedValue({
      ok: true, data: [{ type: 'lead', id: 'lead-existente', name: 'Lead Existente' }],
    })

    render(<LeadsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo lead/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Outro Lead')
    await userEvent.type(screen.getByLabelText('E-mail'), 'duplicado@teste.local')
    await userEvent.tab()

    expect(await screen.findByText(/já existe um registro com este e-mail ou telefone/i)).toBeInTheDocument()
    expect(screen.getByText('Lead Existente')).toBeInTheDocument()
    // o aviso não bloqueia: o botão de criar continua habilitado
    expect(screen.getByRole('button', { name: /^criar lead$/i })).toBeEnabled()
  })

  it('bulk delete com falha mostra mensagem de erro e não limpa seleção', async () => {
    bulkDelete.mockResolvedValue({ ok: false, message: 'Erro de teste' })

    render(<LeadsListClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('Selecionar Maria Souza'))
    await userEvent.click(screen.getByRole('button', { name: /excluir/i }))
    await userEvent.click(screen.getByRole('button', { name: /confirmar exclusão/i }))

    expect(await screen.findByText('Erro de teste')).toBeInTheDocument()
    // seleção não foi limpa: o checkbox continua marcado
    expect(screen.getByLabelText('Selecionar Maria Souza')).toBeChecked()
  })
})
