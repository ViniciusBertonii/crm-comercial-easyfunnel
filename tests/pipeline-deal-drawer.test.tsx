import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DealDrawer } from '@/components/pipeline/deal-drawer'
import type { DealDetail } from '@/server/deal-detail'

const stages = [
  { id: 's1', name: 'Entrada', position: 1, stageType: 'open' as const },
  { id: 's2', name: 'Proposta', position: 2, stageType: 'open' as const },
  { id: 's3', name: 'Ganho', position: 3, stageType: 'won' as const },
  { id: 's4', name: 'Perdido', position: 4, stageType: 'lost' as const },
]

const detail = {
  organizationId: 'org',
  deal: {
    id: 'd1', title: 'Contrato anual', value: 7000, stage_id: 's2', stage_name: 'Proposta',
    stage_entered_at: '2026-09-01T12:00:00.000Z',
    contact: { id: 'c1', name: 'Iara Souza' }, company: { id: 'co1', name: 'Acme Ltda' },
    expected_close_date: '2026-10-10', probability: 60, source: 'Indicação', owner_id: 'u1',
    created_at: '2026-08-01T12:00:00.000Z',
    tags: [{ id: 'tg', name: 'Renovação', color: '#123456' }],
  },
  availableTags: [], availableCompanies: [], availableContacts: [], activityLog: [], notes: [],
  customFieldDefinitions: [], customFieldValues: [],
  openTasks: [{ id: 't1', title: 'Enviar contrato', type: 'general', priority: 'medium', owner_id: null, due_date: '2026-09-20', due_time: null }],
  owners: [{ id: 'u1', name: 'Joana Dias' }],
  timelineMessages: [],
} as unknown as DealDetail

function renderDrawer(over: Partial<React.ComponentProps<typeof DealDrawer>> = {}) {
  return render(
    <DealDrawer
      detail={detail}
      stages={stages}
      lossReasons={[{ id: 'lr1', label: 'Preço' }]}
      now={new Date('2026-09-13T12:00:00.000Z')}
      onClose={vi.fn()}
      onMoveDeal={vi.fn().mockResolvedValue({ ok: true, data: null })}
      conversations={[]}
      {...over}
    />,
  )
}

describe('DealDrawer', () => {
  it('mostra o cliente em destaque, o título do negócio e a idade', () => {
    renderDrawer()
    expect(screen.getByRole('heading', { name: 'Acme Ltda' })).toBeInTheDocument()
    expect(screen.getByText('Contrato anual')).toBeInTheDocument()
    expect(screen.getByText('aberto há 43 dias')).toBeInTheDocument() // criado em 01/08
  })

  it('mostra "aberto hoje" quando o negócio foi criado no mesmo dia', () => {
    renderDrawer({
      detail: {
        ...detail,
        deal: { ...detail.deal, created_at: '2026-09-13T08:00:00.000Z' },
      } as DealDetail,
      now: new Date('2026-09-13T12:00:00.000Z'),
    })
    expect(screen.getByText('aberto hoje')).toBeInTheDocument()
  })

  it('mostra "aberto há 1 dia" no singular quando o negócio tem exatamente um dia', () => {
    renderDrawer({
      detail: {
        ...detail,
        deal: { ...detail.deal, created_at: '2026-09-12T12:00:00.000Z' },
      } as DealDetail,
      now: new Date('2026-09-13T12:00:00.000Z'),
    })
    expect(screen.getByText('aberto há 1 dia')).toBeInTheDocument()
  })

  it('mostra o resumo: valor, responsável, fechamento previsto, probabilidade e origem', () => {
    renderDrawer()
    expect(screen.getByText('R$ 7.000,00')).toBeInTheDocument()
    expect(screen.getByText('Joana Dias')).toBeInTheDocument()
    expect(screen.getByText('10/10/2026')).toBeInTheDocument()
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByText('Indicação')).toBeInTheDocument()
  })

  it('lista as tarefas abertas e as tags', () => {
    renderDrawer()
    expect(screen.getByText('Enviar contrato')).toBeInTheDocument()
    expect(screen.getByText('Renovação')).toBeInTheDocument()
  })

  it('leva à página completa do negócio', () => {
    renderDrawer()
    expect(screen.getByRole('link', { name: /Abrir página/ })).toHaveAttribute('href', '/deals/d1')
  })

  it('move o negócio pela régua de etapas', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Entrada' }))
    expect(onMoveDeal).toHaveBeenCalledWith('d1', 's1', undefined)
  })

  it('pede o motivo antes de marcar como perdido', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Perdido' }))
    expect(onMoveDeal).not.toHaveBeenCalled()
    expect(screen.getByText('Motivo da perda')).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText('Motivo da perda'), 'lr1')
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar perda' }))
    expect(onMoveDeal).toHaveBeenCalledWith('d1', 's4', 'lr1')
  })

  it('marca como ganho direto, sem diálogo', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Ganho' }))
    expect(onMoveDeal).toHaveBeenCalledWith('d1', 's3', undefined)
  })

  it('mostra a mensagem da action quando o movimento é recusado', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: false, message: 'Movimento bloqueado.' })
    renderDrawer({ onMoveDeal })
    await userEvent.click(screen.getByRole('button', { name: 'Entrada' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Movimento bloqueado.')
  })

  it('fecha ao pedir para fechar', async () => {
    const onClose = vi.fn()
    renderDrawer({ onClose })
    await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('usa o contato quando o negócio não tem empresa', () => {
    renderDrawer({
      detail: { ...detail, deal: { ...detail.deal, company: null } } as DealDetail,
    })
    expect(screen.getByRole('heading', { name: 'Iara Souza' })).toBeInTheDocument()
  })
})
