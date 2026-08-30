// tests/unit/companies-list-client.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CompaniesListClient } from '@/app/(app)/companies/companies-list-client'

const createCompany = vi.fn()
vi.mock('@/server/companies.actions', () => ({ createCompany: (...args: unknown[]) => createCompany(...args) }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
const createSavedView = vi.fn()
vi.mock('@/server/saved-views.actions', () => ({
  createSavedView: (...args: unknown[]) => createSavedView(...args),
}))
let searchParamsValue = new URLSearchParams()
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: routerReplace }),
  useSearchParams: () => searchParamsValue,
  usePathname: () => '/companies',
}))

beforeEach(() => {
  searchParamsValue = new URLSearchParams()
  routerReplace.mockClear()
})

const baseProps = {
  organizationId: 'org-1',
  companies: [{ id: 'co1', name: 'Acme Ltda', domain: 'acme.com', segment: 'Varejo', owner_id: null, tags: [] }],
  tags: [],
  currentUserId: 'user-1',
  owners: [{ id: 'user-1', name: 'Você' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

describe('CompaniesListClient — ?new=1', () => {
  it('abre o drawer de criação e limpa o parâmetro da URL', async () => {
    searchParamsValue = new URLSearchParams('new=1')
    render(<CompaniesListClient {...baseProps} />)

    expect(await screen.findByRole('heading', { name: /nova empresa/i })).toBeInTheDocument()
    expect(routerReplace).toHaveBeenCalledWith('/companies', { scroll: false })
  })
})

describe('CompaniesListClient', () => {
  it('renderiza as empresas recebidas', () => {
    render(<CompaniesListClient {...baseProps} />)
    expect(screen.getByText('Acme Ltda')).toBeInTheDocument()
  })

  it('criar uma empresa chama createCompany', async () => {
    createCompany.mockResolvedValue({ ok: true, data: { id: 'co2', name: 'Nova Empresa' } })
    render(<CompaniesListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /nova empresa/i }))
    await userEvent.type(screen.getByLabelText('Nome'), 'Nova Empresa')
    await userEvent.click(screen.getByRole('button', { name: /^criar empresa$/i }))
    await waitFor(() => expect(createCompany).toHaveBeenCalledWith('org-1', expect.objectContaining({ name: 'Nova Empresa' })))
  })

  it('o botao Filtros revela o construtor de filtros com os campos de empresa', async () => {
    render(<CompaniesListClient {...baseProps} />)
    expect(screen.queryByRole('button', { name: /adicionar condição/i })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^filtros$/i }))
    expect(screen.getByRole('button', { name: /adicionar condição/i })).toBeInTheDocument()
  })

  it('salvar view chama createSavedView com entity_type company', async () => {
    createSavedView.mockResolvedValue({ ok: true, data: { id: 'view-1' } })
    vi.spyOn(window, 'prompt').mockReturnValue('Minha view')

    render(<CompaniesListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /salvar view/i }))

    await waitFor(() => expect(createSavedView).toHaveBeenCalledWith(
      'org-1', 'user-1', 'company', 'Minha view', expect.anything()
    ))
  })

  it('falha ao salvar view mostra mensagem de erro', async () => {
    createSavedView.mockResolvedValue({ ok: false, message: 'Erro de teste' })
    vi.spyOn(window, 'prompt').mockReturnValue('Minha view')

    render(<CompaniesListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /salvar view/i }))

    expect(await screen.findByText('Erro de teste')).toBeInTheDocument()
  })
})
