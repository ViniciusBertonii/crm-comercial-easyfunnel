import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealDetailClient } from '@/app/(app)/deals/[id]/deal-detail-client'

const updateDeal = vi.fn()
vi.mock('@/server/deals.actions', () => ({ updateDeal: (...args: unknown[]) => updateDeal(...args) }))
vi.mock('@/server/notes.actions', () => ({
  createNote: vi.fn().mockResolvedValue({ ok: true, data: {} }), deleteNote: vi.fn(), togglePinNote: vi.fn(),
}))
vi.mock('@/server/custom-fields.actions', () => ({
  upsertCustomFieldValue: vi.fn(), createCustomFieldDefinition: vi.fn(), deleteCustomFieldValue: vi.fn(),
}))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/companies.actions', () => ({ createCompany: vi.fn() }))
vi.mock('@/server/contacts.actions', () => ({ createContact: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  deal: {
    id: 'deal-1', title: 'Negócio Acme', value: 5000, stage_name: 'Novo Lead',
    contact: { id: 'c1', name: 'Ana Souza' }, company: null,
    expected_close_date: null, probability: null, tags: [],
  },
  availableTags: [],
  availableCompanies: [],
  availableContacts: [{ id: 'c1', name: 'Ana Souza' }],
  activityLog: [],
  notes: [],
  customFieldDefinitions: [],
  customFieldValues: [],
}

describe('DealDetailClient', () => {
  // `updateDeal` é um `vi.fn()` de escopo de módulo (por causa do hoisting do `vi.mock`), então
  // seu histórico de chamadas atravessa testes dentro deste arquivo a menos que seja limpo —
  // sem isso, o teste de "sem contato nem empresa" veria a chamada feita pelo teste anterior.
  beforeEach(() => {
    updateDeal.mockClear()
  })

  it('mostra o título e a etapa do negócio', () => {
    render(<DealDetailClient {...baseProps} />)
    expect(screen.getByText('Negócio Acme')).toBeInTheDocument()
    expect(screen.getByText(/etapa: novo lead/i)).toBeInTheDocument()
  })

  it('editar o título chama updateDeal', async () => {
    updateDeal.mockResolvedValue({ ok: true, data: {} })
    render(<DealDetailClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    const titleInput = screen.getByLabelText('Título')
    await userEvent.clear(titleInput)
    await userEvent.type(titleInput, 'Negócio Editado')
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))
    await waitFor(() => expect(updateDeal).toHaveBeenCalledWith('deal-1', expect.objectContaining({ title: 'Negócio Editado' })))
  })

  it('salvar sem contato nem empresa mostra erro e não chama updateDeal', async () => {
    render(<DealDetailClient {...baseProps} deal={{ ...baseProps.deal, contact: null }} />)
    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    await userEvent.click(screen.getByRole('button', { name: /^salvar$/i }))
    expect(await screen.findByText('Selecione um contato ou uma empresa.')).toBeInTheDocument()
    expect(updateDeal).not.toHaveBeenCalled()
  })
})
