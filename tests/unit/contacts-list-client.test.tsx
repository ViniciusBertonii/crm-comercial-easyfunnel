// tests/unit/contacts-list-client.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ContactsListClient } from '@/app/(app)/contacts/contacts-list-client'

const createContact = vi.fn()
vi.mock('@/server/contacts.actions', () => ({
  createContact: (...args: unknown[]) => createContact(...args),
}))
const checkDuplicates = vi.fn()
vi.mock('@/server/leads.actions', () => ({
  checkDuplicates: (...args: unknown[]) => checkDuplicates(...args),
}))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
const createCompany = vi.fn()
vi.mock('@/server/companies.actions', () => ({
  createCompany: (...args: unknown[]) => createCompany(...args),
}))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
vi.mock('@/server/saved-views.actions', () => ({ createSavedView: vi.fn() }))
let searchParamsValue = new URLSearchParams()
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: routerReplace }),
  useSearchParams: () => searchParamsValue,
  usePathname: () => '/contacts',
}))

beforeEach(() => {
  searchParamsValue = new URLSearchParams()
  routerReplace.mockClear()
})

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  contacts: [{ id: 'c1', name: 'João Lima', email: 'joao@teste.local', phone: '11999990000', whatsapp: null, position: 'Gerente', owner_id: null, tags: [] }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  companies: [{ id: 'co-1', name: 'Acme Ltda' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('ContactsListClient — ?new=1', () => {
  it('abre o drawer de criação e limpa o parâmetro da URL', async () => {
    searchParamsValue = new URLSearchParams('new=1')
    render(<ContactsListClient {...baseProps} />)

    expect(await screen.findByRole('heading', { name: /novo contato/i })).toBeInTheDocument()
    expect(routerReplace).toHaveBeenCalledWith('/contacts', { scroll: false })
  })
})

describe('ContactsListClient', () => {
  it('renderiza os contatos recebidos', () => {
    render(<ContactsListClient {...baseProps} />)
    expect(screen.getByText('João Lima')).toBeInTheDocument()
  })

  it('criar um contato sem duplicidade chama createContact', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createContact.mockResolvedValue({ ok: true, data: { id: 'c2', name: 'Novo Contato' } })

    render(<ContactsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo contato/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Novo Contato')
    await userEvent.click(screen.getByRole('button', { name: /^criar contato$/i }))

    await waitFor(() => expect(createContact).toHaveBeenCalledWith('org-1', expect.objectContaining({ name: 'Novo Contato' })))
  })

  it('escolher uma empresa no drawer envia company_id para createContact', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createContact.mockResolvedValue({ ok: true, data: { id: 'c3', name: 'Com Empresa' } })

    render(<ContactsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo contato/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Com Empresa')
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Acme Ltda' }))
    await userEvent.click(screen.getByRole('button', { name: /^criar contato$/i }))

    await waitFor(() => expect(createContact).toHaveBeenCalledWith(
      'org-1', expect.objectContaining({ name: 'Com Empresa', company_id: 'co-1' })
    ))
  })

  it('criar uma empresa inline no drawer chama createCompany e a associa ao contato', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createCompany.mockResolvedValue({ ok: true, data: { id: 'co-2', name: 'Nova Empresa' } })
    createContact.mockResolvedValue({ ok: true, data: { id: 'c4', name: 'Inline' } })

    render(<ContactsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo contato/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Inline')
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar empresa...'), 'Nova Empresa')
    await userEvent.click(screen.getByRole('option', { name: /criar empresa "nova empresa"/i }))
    await userEvent.click(screen.getByRole('button', { name: /^criar contato$/i }))

    expect(createCompany).toHaveBeenCalledWith('org-1', { name: 'Nova Empresa' })
    await waitFor(() => expect(createContact).toHaveBeenCalledWith(
      'org-1', expect.objectContaining({ company_id: 'co-2' })
    ))
  })
})
