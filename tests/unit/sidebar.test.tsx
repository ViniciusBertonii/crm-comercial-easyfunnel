import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Sidebar } from '@/components/layout/sidebar'

vi.mock('next/navigation', () => ({ usePathname: () => '/tasks' }))

const counters = { openLeads: 12, openDeals: 18, unreadConversations: 3, tasksToday: 7 }

describe('Sidebar (N1)', () => {
  it('mostra a organização e os três grupos com seus itens', () => {
    render(<Sidebar organizationName="Steel Fit Academias" memberCount={4} counters={counters} />)
    expect(screen.getByText('Steel Fit Academias')).toBeInTheDocument()
    const vendas = screen.getByRole('group', { name: 'Vendas' })
    expect(within(vendas).getByRole('link', { name: /pipeline/i })).toBeInTheDocument()
    const atendimento = screen.getByRole('group', { name: 'Atendimento' })
    expect(within(atendimento).getByRole('link', { name: /conversas/i })).toBeInTheDocument()
    const gestao = screen.getByRole('group', { name: 'Gestão' })
    expect(within(gestao).getByRole('link', { name: /automações/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /configurações/i })).toBeInTheDocument()
  })

  it('marca a rota atual como ativa', () => {
    render(<Sidebar organizationName="Org" memberCount={1} counters={counters} />)
    expect(screen.getByRole('link', { name: /tarefas/i })).toHaveAttribute('data-active', 'true')
    expect(screen.getByRole('link', { name: /leads/i })).toHaveAttribute('data-active', 'false')
    expect(screen.getByRole('link', { name: /tarefas/i })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /leads/i })).not.toHaveAttribute('aria-current')
  })

  it('mostra os contadores, com "hoje" nas tarefas, e esconde contador zerado', () => {
    render(<Sidebar organizationName="Org" memberCount={1} counters={{ ...counters, openLeads: 0 }} />)
    expect(screen.getByRole('link', { name: /conversas/i })).toHaveTextContent('3')
    expect(screen.getByRole('link', { name: /tarefas/i })).toHaveTextContent('7 hoje')
    expect(screen.getByRole('link', { name: /leads/i })).not.toHaveTextContent('0')
  })

  it('recolhe e esconde os rótulos ao clicar no botão de recolher', async () => {
    render(<Sidebar organizationName="Org" memberCount={1} counters={counters} />)
    await userEvent.click(screen.getByRole('button', { name: /recolher menu/i }))
    expect(screen.queryByText('Tarefas')).not.toBeInTheDocument()
  })
})
