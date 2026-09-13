import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeToggle } from '@/components/theme/theme-toggle'

vi.mock('@/server/theme.actions', () => ({ setTheme: vi.fn() }))

describe('ThemeToggle', () => {
  beforeEach(() => { document.documentElement.dataset.theme = 'dark' })

  it('aplica o claro na hora e salva', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockResolvedValue({ ok: true, data: 'light' })
    render(<ThemeToggle initialTheme="dark" />)
    await userEvent.click(screen.getByRole('radio', { name: 'Claro' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(setTheme).toHaveBeenCalledWith('light')
    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked()
  })

  it('volta ao tema anterior e mostra a mensagem quando a action falha', async () => {
    const { setTheme } = await import('@/server/theme.actions')
    vi.mocked(setTheme).mockResolvedValue({ ok: false, message: 'Não foi possível salvar o tema.' })
    render(<ThemeToggle initialTheme="dark" />)
    await userEvent.click(screen.getByRole('radio', { name: 'Claro' }))
    expect(await screen.findByText('Não foi possível salvar o tema.')).toBeInTheDocument()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked()
  })
})
