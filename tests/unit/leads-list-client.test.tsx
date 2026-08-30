// tests/unit/leads-list-client.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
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
const createCompany = vi.fn()
vi.mock('@/server/companies.actions', () => ({
  createCompany: (...args: unknown[]) => createCompany(...args),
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
let searchParamsValue = new URLSearchParams()
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: routerReplace }),
  useSearchParams: () => searchParamsValue,
  usePathname: () => '/leads',
}))

beforeEach(() => {
  searchParamsValue = new URLSearchParams()
  routerReplace.mockClear()
})

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  leads: [{ id: 'lead-1', name: 'Maria Souza', email: 'maria@teste.local', phone: '11999990000', status: 'novo', temperature: 'morno', owner_id: null, tags: [] }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  companies: [{ id: 'co-1', name: 'Acme Ltda' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('LeadsListClient — ?new=1', () => {
  it('abre o drawer de criação e limpa o parâmetro da URL', async () => {
    searchParamsValue = new URLSearchParams('new=1')
    render(<LeadsListClient {...baseProps} />)

    expect(await screen.findByRole('heading', { name: /novo lead/i })).toBeInTheDocument()
    expect(routerReplace).toHaveBeenCalledWith('/leads', { scroll: false })
  })

  it('preserva os outros parâmetros ao limpar new=1', async () => {
    searchParamsValue = new URLSearchParams('new=1&sort=name:asc')
    render(<LeadsListClient {...baseProps} />)

    await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/leads?sort=name%3Aasc', { scroll: false }))
  })

  it('sem new=1 o drawer começa fechado e a URL não é reescrita', () => {
    render(<LeadsListClient {...baseProps} />)
    expect(screen.queryByRole('heading', { name: /novo lead/i })).not.toBeInTheDocument()
    expect(routerReplace).not.toHaveBeenCalled()
  })
})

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

  it('escolher uma empresa no drawer envia company_id para createLead', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createLead.mockResolvedValue({ ok: true, data: { id: 'lead-2', name: 'Com Empresa' } })

    render(<LeadsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo lead/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Com Empresa')
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Acme Ltda' }))
    await userEvent.click(screen.getByRole('button', { name: /^criar lead$/i }))

    await waitFor(() => expect(createLead).toHaveBeenCalledWith(
      'org-1', expect.objectContaining({ name: 'Com Empresa', company_id: 'co-1' })
    ))
  })

  it('criar uma empresa inline no drawer chama createCompany e a associa ao lead', async () => {
    checkDuplicates.mockResolvedValue({ ok: true, data: [] })
    createCompany.mockResolvedValue({ ok: true, data: { id: 'co-2', name: 'Nova Empresa' } })
    createLead.mockResolvedValue({ ok: true, data: { id: 'lead-3', name: 'Inline' } })

    render(<LeadsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo lead/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Inline')
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar empresa...'), 'Nova Empresa')
    await userEvent.click(screen.getByRole('option', { name: /criar empresa "nova empresa"/i }))
    await userEvent.click(screen.getByRole('button', { name: /^criar lead$/i }))

    expect(createCompany).toHaveBeenCalledWith('org-1', { name: 'Nova Empresa' })
    await waitFor(() => expect(createLead).toHaveBeenCalledWith(
      'org-1', expect.objectContaining({ company_id: 'co-2' })
    ))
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
