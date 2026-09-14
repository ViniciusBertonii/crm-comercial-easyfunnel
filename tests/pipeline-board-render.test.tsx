import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Board } from '@/components/pipeline/board'
import type { BoardStage } from '@/server/pipeline-board'
import type { BoardDeal } from '@/lib/pipeline/board'

const NOW = new Date('2026-09-13T12:00:00.000Z')

const stages: BoardStage[] = [
  { id: 's1', name: 'Entrada', position: 1, stageType: 'open', openValue: 500, openCount: 1, avgDaysInStage: 4, entryConversionPct: null, closedThisMonth: 0 },
  { id: 's2', name: 'Proposta', position: 2, stageType: 'open', openValue: 1500, openCount: 2, avgDaysInStage: 9, entryConversionPct: 60, closedThisMonth: 0 },
  { id: 's3', name: 'Ganho', position: 3, stageType: 'won', openValue: 0, openCount: 0, avgDaysInStage: null, entryConversionPct: null, closedThisMonth: 8000 },
  { id: 's4', name: 'Perdido', position: 4, stageType: 'lost', openValue: 0, openCount: 0, avgDaysInStage: null, entryConversionPct: null, closedThisMonth: 2000 },
]

function deal(over: Partial<BoardDeal> & { id: string; stageId: string }): BoardDeal {
  return {
    title: 'Negócio', clientName: 'Cliente', value: 500, ownerName: null,
    stageEnteredAt: '2026-09-09T12:00:00.000Z', reasons: [], nextTask: null, unreadCount: 0, tags: [],
    ...over,
  }
}

const deals = [
  deal({ id: 'a', stageId: 's1', clientName: 'Alfa', value: 500 }),
  deal({ id: 'b', stageId: 's2', clientName: 'Bravo', value: 1000 }),
  deal({ id: 'c', stageId: 's2', clientName: 'Charlie', value: 500, reasons: ['overdue_task'] }),
]

function renderBoard(over: Partial<React.ComponentProps<typeof Board>> = {}) {
  return render(
    <Board
      stages={stages}
      deals={deals}
      lossReasons={[{ id: 'lr1', label: 'Preço' }]}
      now={NOW}
      onMoveDeal={vi.fn().mockResolvedValue({ ok: true, data: null })}
      onOpenDeal={vi.fn()}
      {...over}
    />,
  )
}

describe('Board', () => {
  it('mostra as etapas abertas com nome, valor, quantidade e média de dias', () => {
    renderBoard()
    const entrada = screen.getByRole('list', { name: 'Etapa Entrada' })
    expect(entrada).toBeInTheDocument()
    expect(screen.getByText('Proposta')).toBeInTheDocument()
    expect(screen.getByText('R$ 1,5 mil')).toBeInTheDocument()
    expect(screen.getByText('2 negócios')).toBeInTheDocument()
    expect(screen.getByText('9 dias em média')).toBeInTheDocument()
  })

  it('mostra a conversão no encaixe entre etapas', () => {
    renderBoard()
    expect(screen.getByText('60%')).toBeInTheDocument()
  })

  it('ordena a coluna com quem pede atenção primeiro', () => {
    renderBoard()
    const proposta = screen.getByRole('list', { name: 'Etapa Proposta' })
    const nomes = Array.from(proposta.querySelectorAll('article')).map(
      (card) => card.textContent?.slice(0, 7) ?? '',
    )
    expect(nomes[0]).toContain('Charlie')
  })

  it('dá às etapas abertas largura proporcional, com o mínimo de 272px', () => {
    renderBoard()
    const entrada = screen.getByRole('list', { name: 'Etapa Entrada' }).parentElement!
    expect(Number.parseInt(entrada.style.width, 10)).toBeGreaterThanOrEqual(272)
  })

  it('põe Ganho e Perdido como colunas estreitas com o total do mês', () => {
    renderBoard()
    expect(screen.getByRole('list', { name: 'Etapa Ganho' })).toBeInTheDocument()
    expect(screen.getByText('R$ 8 mil')).toBeInTheDocument()
    expect(screen.getByText('R$ 2 mil')).toBeInTheDocument()
  })

  it('não mostra diálogo de motivo de perda antes de haver um movimento', () => {
    renderBoard()
    expect(screen.queryByText('Motivo da perda')).not.toBeInTheDocument()
  })

})
