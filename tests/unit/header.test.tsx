// tests/unit/header.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

vi.mock('@/server/search.actions', () => ({
  searchEntities: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}))

describe('Header', () => {
  it('mostra o nome da organizacao e a busca global', () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    expect(screen.getByText('Steel Fit Academias')).toBeInTheDocument()
    expect(screen.getByLabelText(/busca global/i)).toBeInTheDocument()
  })

  it('lista as opcoes de entidade no menu Criar', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    await userEvent.click(screen.getByRole('button', { name: /criar/i }))
    expect(screen.getByRole('menuitem', { name: 'Lead' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Negócio' })).toBeInTheDocument()
  })

  it('mostra estado vazio no popover de notificacoes', async () => {
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText(/nenhuma notificação/i)).toBeInTheDocument()
  })

  it('digitar na busca mostra os resultados retornados', async () => {
    const { searchEntities } = await import('@/server/search.actions')
    vi.mocked(searchEntities).mockResolvedValue({
      ok: true, data: [{ type: 'lead', id: 'lead-1', name: 'Maria Souza', subtitle: 'maria@teste.local' }],
    })
    render(<Header userEmail="ana@empresa.com" organizationName="Steel Fit Academias" organizationId="org-1" />)
    await userEvent.type(screen.getByLabelText(/busca global/i), 'Maria')
    expect(await screen.findByText('Maria Souza')).toBeInTheDocument()
  })
})
