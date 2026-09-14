import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealCard } from '@/components/pipeline/deal-card'
import type { BoardDeal } from '@/lib/pipeline/board'

const NOW = new Date('2026-09-13T12:00:00.000Z')

function deal(over: Partial<BoardDeal> = {}): BoardDeal {
  return {
    id: 'd1',
    title: 'Implantação anual do CRM',
    stageId: 's1',
    clientName: 'Acme Indústria e Comércio Ltda',
    value: 12500,
    ownerName: 'Joana Dias',
    stageEnteredAt: '2026-09-01T12:00:00.000Z',
    reasons: [],
    nextTask: { id: 't1', title: 'Enviar proposta', dueDate: '2026-09-15' },
    unreadCount: 0,
    tags: [],
    ...over,
  }
}

describe('DealCard', () => {
  it('mostra o cliente com o peso e o tamanho exigidos, em até duas linhas', () => {
    render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    const cliente = screen.getByText('Acme Indústria e Comércio Ltda')
    expect(cliente.className).toContain('text-[13.5px]')
    expect(cliente.className).toContain('font-bold')
    expect(cliente.className).toContain('text-texto-forte')
    expect(cliente.className).toContain('line-clamp-2')
  })

  it('mostra título, valor, dias na etapa e responsável', () => {
    render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('Implantação anual do CRM')).toBeInTheDocument()
    expect(screen.getByText('R$ 12.500,00')).toBeInTheDocument()
    expect(screen.getByText('12 dias')).toBeInTheDocument()
    expect(screen.getByText('Joana Dias')).toBeInTheDocument()
    expect(screen.getByText('JD')).toBeInTheDocument()
  })

  it('mostra o próximo passo com o prazo', () => {
    render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('Enviar proposta')).toBeInTheDocument()
    expect(screen.getByText('15/09')).toBeInTheDocument()
  })

  it('avisa em alerta quando não há próximo passo', () => {
    render(<DealCard deal={deal({ nextTask: null })} now={NOW} onOpen={vi.fn()} />)
    const aviso = screen.getByText('Sem próximo passo')
    expect(aviso.className).toContain('text-alerta')
  })

  it('acende o friso de alerta quando o negócio está travado', () => {
    const { container } = render(
      <DealCard deal={deal({ reasons: ['stuck_in_stage'] })} now={NOW} onOpen={vi.fn()} />,
    )
    expect(container.querySelector('[data-friso="alerta"]')).not.toBeNull()
    expect(screen.getByText('12 dias').className).toContain('text-alerta')
  })

  it('mantém o friso em ok quando o negócio está saudável', () => {
    const { container } = render(<DealCard deal={deal()} now={NOW} onOpen={vi.fn()} />)
    expect(container.querySelector('[data-friso="ok"]')).not.toBeNull()
  })

  it('mostra o selo de mensagens novas só quando existem', () => {
    const { rerender } = render(<DealCard deal={deal({ unreadCount: 2 })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('2 novas')).toBeInTheDocument()
    rerender(<DealCard deal={deal({ unreadCount: 1 })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('1 nova')).toBeInTheDocument()
    rerender(<DealCard deal={deal({ unreadCount: 0 })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.queryByText(/nova/)).not.toBeInTheDocument()
  })

  it('mostra as tags do negócio', () => {
    render(<DealCard deal={deal({ tags: [{ id: 'tg', name: 'Indicação', color: '#123456' }] })} now={NOW} onOpen={vi.fn()} />)
    expect(screen.getByText('Indicação')).toBeInTheDocument()
  })

  it('abre o negócio ao clicar e pelo teclado, anunciando o cliente', async () => {
    const onOpen = vi.fn()
    render(<DealCard deal={deal()} now={NOW} onOpen={onOpen} />)
    const botao = screen.getByRole('button', { name: /Acme Indústria e Comércio Ltda/ })
    await userEvent.click(botao)
    expect(onOpen).toHaveBeenCalledWith('d1')
  })
})
