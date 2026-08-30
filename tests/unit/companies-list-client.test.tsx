// tests/unit/companies-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CompaniesListClient } from '@/app/(app)/companies/companies-list-client'

const createCompany = vi.fn()
vi.mock('@/server/companies.actions', () => ({ createCompany: (...args: unknown[]) => createCompany(...args) }))
vi.mock('@/server/tags.actions', () => ({ createTag: vi.fn(), attachTag: vi.fn(), detachTag: vi.fn() }))
vi.mock('@/server/bulk-actions.actions', () => ({
  bulkUpdateOwner: vi.fn(), bulkAddTag: vi.fn(), bulkRemoveTag: vi.fn(), bulkDelete: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const baseProps = {
  organizationId: 'org-1',
  companies: [{ id: 'co1', name: 'Acme Ltda', domain: 'acme.com', segment: 'Varejo', owner_id: null, tags: [] }],
  tags: [],
  owners: [{ id: 'user-1', name: 'Você' }],
  initialSort: { field: 'created_at', direction: 'desc' as const },
}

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
})
