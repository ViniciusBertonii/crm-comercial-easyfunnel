// tests/unit/deals-list-client.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealsListClient } from '@/app/(app)/deals/deals-list-client'

const createDeal = vi.fn()
vi.mock('@/server/deals.actions', () => ({ createDeal: (...args: unknown[]) => createDeal(...args) }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/companies.actions', () => ({ createCompany: vi.fn() }))
vi.mock('@/server/contacts.actions', () => ({ createContact: vi.fn() }))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
vi.mock('@/server/saved-views.actions', () => ({ createSavedView: vi.fn() }))
let searchParamsValue = new URLSearchParams()
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: routerReplace }),
  useSearchParams: () => searchParamsValue,
  usePathname: () => '/deals',
}))

const baseProps = {
  organizationId: 'org-1',
  currentUserId: 'user-1',
  deals: [{
    id: 'deal-1', title: 'Negócio Acme', value: 5000, stage_name: 'Novo Lead',
    contact: { id: 'c1', name: 'Ana Souza' }, company: null, owner_id: null, tags: [],
  }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  pipelines: [{
    id: 'pipe-1',
    name: 'Vendas',
    stages: [
      { id: 'stage-1', name: 'Novo Lead', position: 0, stage_type: 'open' as const },
      { id: 'stage-2', name: 'Ganho', position: 1, stage_type: 'won' as const },
      { id: 'stage-3', name: 'Perdido', position: 2, stage_type: 'lost' as const },
    ],
  }],
  availableCompanies: [],
  availableContacts: [{ id: 'c1', name: 'Ana Souza' }],
  savedViews: [],
  initialFilter: null,
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

beforeEach(() => {
  createDeal.mockClear()
  searchParamsValue = new URLSearchParams()
  routerReplace.mockClear()
})

describe('DealsListClient — ?new=1', () => {
  it('abre o drawer de criação e limpa o parâmetro da URL', async () => {
    searchParamsValue = new URLSearchParams('new=1')
    render(<DealsListClient {...baseProps} />)

    expect(await screen.findByRole('heading', { name: /novo negócio/i })).toBeInTheDocument()
    expect(routerReplace).toHaveBeenCalledWith('/deals', { scroll: false })
  })
})

describe('DealsListClient', () => {
  it('renderiza os negócios recebidos', () => {
    render(<DealsListClient {...baseProps} />)
    expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
  })

  it('criar um negócio com contato selecionado chama createDeal', async () => {
    createDeal.mockResolvedValue({ ok: true, data: { id: 'deal-2', title: 'Novo Negócio' } })
    render(<DealsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo negócio/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Novo Negócio')
    await userEvent.click(screen.getByRole('button', { name: /selecionar contato/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Ana Souza' }))
    await userEvent.click(screen.getByRole('button', { name: /^criar negócio$/i }))
    await waitFor(() => expect(createDeal).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Novo Negócio', pipeline_id: 'pipe-1', stage_id: 'stage-1', contact_id: 'c1',
    })))
  })

  it('sem contato nem empresa selecionados, mostra erro sem chamar createDeal', async () => {
    render(<DealsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo negócio/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Negócio Sem Vínculo')
    await userEvent.click(screen.getByRole('button', { name: /^criar negócio$/i }))
    expect(await screen.findByText('Selecione um contato ou uma empresa.')).toBeInTheDocument()
    expect(createDeal).not.toHaveBeenCalled()
  })

  it('o seletor de etapa só oferece etapas abertas, nunca ganho/perdido', async () => {
    render(<DealsListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /novo negócio/i }))
    const stageSelect = screen.getByLabelText('Etapa') as HTMLSelectElement
    const optionLabels = Array.from(stageSelect.options).map((o) => o.text)
    expect(optionLabels).toEqual(['Novo Lead'])
    expect(optionLabels).not.toContain('Ganho')
    expect(optionLabels).not.toContain('Perdido')
  })
})
