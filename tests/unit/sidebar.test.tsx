// tests/unit/sidebar.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Sidebar } from '@/components/layout/sidebar'

vi.mock('next/navigation', () => ({ usePathname: () => '/tasks' }))

describe('Sidebar', () => {
  it('renderiza os itens principais e o de configuracoes', () => {
    render(<Sidebar />)
    expect(screen.getByRole('link', { name: /início/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /tarefas/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /configurações/i })).toBeInTheDocument()
  })

  it('marca a rota atual como ativa', () => {
    render(<Sidebar />)
    expect(screen.getByRole('link', { name: /tarefas/i })).toHaveAttribute('data-active', 'true')
    expect(screen.getByRole('link', { name: /leads/i })).toHaveAttribute('data-active', 'false')
  })

  it('recolhe e esconde os rotulos ao clicar no botao de recolher', async () => {
    render(<Sidebar />)
    await userEvent.click(screen.getByRole('button', { name: /recolher menu/i }))
    expect(screen.queryByText('Tarefas')).not.toBeInTheDocument()
  })
})
