import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from '@/components/theme/theme-toggle'
import { renderWithTheme } from '../helpers/theme'
import { ThemeProvider } from '@/components/theme/theme-provider'

vi.mock('@/server/theme.actions', () => ({ setTheme: vi.fn() }))

describe('ThemeToggle', () => {
  beforeEach(async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockReset()
    document.documentElement.dataset.theme = 'dark'
  })

  it('é um grupo de dois botões com aria-pressed', () => {
    renderWithTheme(<ThemeToggle />)
    expect(screen.getByRole('group', { name: 'Tema da interface' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('aplica o claro na hora e salva', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockResolvedValue({ ok: true, data: 'light' })
    renderWithTheme(<ThemeToggle />)
    await userEvent.click(screen.getByRole('button', { name: 'Claro' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(setTheme).toHaveBeenCalledWith('light')
    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('volta ao tema anterior e mostra a mensagem quando a action falha', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockResolvedValue({ ok: false, message: 'Não foi possível salvar o tema.' })
    renderWithTheme(<ThemeToggle />)
    await userEvent.click(screen.getByRole('button', { name: 'Claro' }))
    expect(await screen.findByText('Não foi possível salvar o tema.')).toBeInTheDocument()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('ignora cliques enquanto uma troca está pendente, sem disabled nativo (foco preservado)', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    let resolveFirst: (value: { ok: true; data: 'light' }) => void
    const first = new Promise<{ ok: true; data: 'light' }>((resolve) => { resolveFirst = resolve })
    vi.mocked(setTheme).mockReturnValueOnce(first)
    renderWithTheme(<ThemeToggle />)

    await userEvent.click(screen.getByRole('button', { name: 'Claro' }))
    const escuro = screen.getByRole('button', { name: 'Escuro' })
    expect(escuro).toHaveAttribute('aria-disabled', 'true')
    expect(escuro).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Claro' })).toHaveFocus()
    await userEvent.click(escuro)
    expect(setTheme).toHaveBeenCalledTimes(1)

    resolveFirst!({ ok: true, data: 'light' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Escuro' })).not.toHaveAttribute('aria-disabled'))
    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('acompanha o tema do perfil quando o servidor re-renderiza com outro valor', () => {
    const { rerender } = render(<ThemeProvider initialTheme="dark"><ThemeToggle /></ThemeProvider>)
    expect(screen.getByRole('button', { name: 'Escuro' })).toHaveAttribute('aria-pressed', 'true')
    rerender(<ThemeProvider initialTheme="light"><ThemeToggle /></ThemeProvider>)
    expect(screen.getByRole('button', { name: 'Claro' })).toHaveAttribute('aria-pressed', 'true')
  })
})
