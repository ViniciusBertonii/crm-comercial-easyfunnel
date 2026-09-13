// tests/unit/header.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Header } from '@/components/layout/header'
import { ThemeToggle } from '@/components/theme/theme-toggle'
import { renderWithTheme } from '../helpers/theme'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

vi.mock('@/server/search.actions', () => ({
  searchEntities: vi.fn().mockResolvedValue({ ok: true, data: [] }),
}))

vi.mock('@/server/theme.actions', () => ({ setTheme: vi.fn().mockResolvedValue({ ok: true, data: 'light' }) }))

const props = { userEmail: 'ana@empresa.com', organizationId: 'org-1' }

describe('Header', () => {
  beforeEach(async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockReset()
    vi.mocked(setTheme).mockResolvedValue({ ok: true, data: 'light' })
    document.documentElement.dataset.theme = 'dark'
  })

  it('mostra a busca global com o atalho ⌘K', () => {
    renderWithTheme(<Header {...props} />)
    expect(screen.getByLabelText(/busca global/i)).toBeInTheDocument()
    expect(screen.getByText('⌘K')).toBeInTheDocument()
  })

  it('lista as opcoes de entidade no menu Novo', async () => {
    renderWithTheme(<Header {...props} />)
    await userEvent.click(screen.getByRole('button', { name: /novo/i }))
    expect(screen.getByRole('menuitem', { name: 'Lead' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Negócio' })).toBeInTheDocument()
  })

  it('troca o tema pelo menu do perfil', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    renderWithTheme(<Header {...props} />)
    await userEvent.click(screen.getByLabelText('Menu do perfil'))
    await userEvent.click(screen.getByRole('menuitem', { name: /tema claro/i }))
    expect(setTheme).toHaveBeenCalledWith('light')
  })

  it('volta ao tema anterior e mostra o erro inline (sem alert) quando salvar o tema falha', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockResolvedValue({ ok: false, message: 'Não foi possível salvar o tema.' })
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    renderWithTheme(<Header {...props} />)
    await userEvent.click(screen.getByLabelText('Menu do perfil'))
    await userEvent.click(screen.getByRole('menuitem', { name: /tema claro/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar o tema.')
    expect(screen.getByRole('alert')).toHaveClass('text-alerta')
    expect(alertSpy).not.toHaveBeenCalled()
    expect(document.documentElement.dataset.theme).toBe('dark')
    alertSpy.mockRestore()
  })

  it('menu do perfil e seletor de Configurações compartilham o mesmo estado', async () => {
    renderWithTheme(<><Header {...props} /><ThemeToggle /></>)
    // troca pelo seletor → o menu passa a oferecer o tema escuro
    await userEvent.click(screen.getByRole('button', { name: 'Claro' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Claro' })).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(screen.getByLabelText('Menu do perfil'))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Usar tema escuro' }))
    // troca pelo menu → o seletor marca Escuro
    await waitFor(() => expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true'))
    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'false')
    expect(document.documentElement.dataset.theme).toBe('dark')
    await userEvent.click(screen.getByLabelText('Menu do perfil'))
    expect(await screen.findByRole('menuitem', { name: 'Usar tema claro' })).toBeInTheDocument()
    const { setTheme } = await import('@/server/theme.actions')
    expect(vi.mocked(setTheme).mock.calls).toEqual([['light'], ['dark']])
  })

  it('reabrir o menu com a troca em voo mostra o tema novo, desabilitado, sem segunda chamada', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    let resolve!: (value: { ok: true; data: 'light' }) => void
    vi.mocked(setTheme).mockReturnValue(new Promise((r) => { resolve = r }))
    renderWithTheme(<Header {...props} />)
    await userEvent.click(screen.getByLabelText('Menu do perfil'))
    await userEvent.click(screen.getByRole('menuitem', { name: /tema claro/i }))
    await userEvent.click(screen.getByLabelText('Menu do perfil'))
    const item = await screen.findByRole('menuitem', { name: 'Usar tema escuro' })
    expect(item).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(item, { pointerEventsCheck: 0 })
    expect(setTheme).toHaveBeenCalledTimes(1)
    resolve({ ok: true, data: 'light' })
    await waitFor(() => expect(screen.getByRole('menuitem', { name: 'Usar tema escuro' })).not.toHaveAttribute('aria-disabled'))
  })

  it('mostra estado vazio no popover de notificacoes', async () => {
    renderWithTheme(<Header {...props} />)
    await userEvent.click(screen.getByLabelText(/notificações/i))
    expect(screen.getByText(/nenhuma notificação/i)).toBeInTheDocument()
  })

  it('digitar na busca mostra os resultados retornados', async () => {
    const { searchEntities } = await import('@/server/search.actions')
    vi.mocked(searchEntities).mockResolvedValue({
      ok: true, data: [{ type: 'lead', id: 'lead-1', name: 'Maria Souza', subtitle: 'maria@teste.local' }],
    })
    renderWithTheme(<Header {...props} />)
    await userEvent.type(screen.getByLabelText(/busca global/i), 'Maria')
    expect(await screen.findByText('Maria Souza')).toBeInTheDocument()
  })
})
