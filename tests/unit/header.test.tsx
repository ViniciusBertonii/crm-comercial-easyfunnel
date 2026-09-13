// tests/unit/header.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

vi.mock('@/server/search.actions', () => ({
  searchEntities: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}))

vi.mock('@/server/theme.actions', () => ({ setTheme: vi.fn().mockResolvedValue({ ok: true, data: 'light' }) }))

const props = { userEmail: 'ana@empresa.com', organizationId: 'org-1', theme: 'dark' as const }

describe('Header', () => {
  it('mostra a busca global com o atalho ⌘K', () => {
    render(<Header {...props} />)
    expect(screen.getByLabelText(/busca global/i)).toBeInTheDocument()
    expect(screen.getByText('⌘K')).toBeInTheDocument()
  })

  it('lista as opcoes de entidade no menu Novo', async () => {
    render(<Header {...props} />)
    await userEvent.click(screen.getByRole('button', { name: /novo/i }))
    expect(screen.getByRole('menuitem', { name: 'Lead' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Negócio' })).toBeInTheDocument()
  })

  it('troca o tema pelo menu do perfil', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    render(<Header {...props} />)
    await userEvent.click(screen.getByLabelText('Menu do perfil'))
    await userEvent.click(screen.getByRole('menuitem', { name: /tema claro/i }))
    expect(setTheme).toHaveBeenCalledWith('light')
  })

  it('mostra estado vazio no popover de notificacoes', async () => {
    render(<Header {...props} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText(/nenhuma notificação/i)).toBeInTheDocument()
  })

  it('digitar na busca mostra os resultados retornados', async () => {
    const { searchEntities } = await import('@/server/search.actions')
    vi.mocked(searchEntities).mockResolvedValue({
      ok: true, data: [{ type: 'lead', id: 'lead-1', name: 'Maria Souza', subtitle: 'maria@teste.local' }],
    })
    render(<Header {...props} />)
    await userEvent.type(screen.getByLabelText(/busca global/i), 'Maria')
    expect(await screen.findByText('Maria Souza')).toBeInTheDocument()
  })
})
