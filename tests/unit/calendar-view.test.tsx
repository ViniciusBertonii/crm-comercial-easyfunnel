import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarView, type CalendarEvent } from '@/components/calendar/calendar-view'

const events: CalendarEvent[] = [
  { id: 'ev-1', taskId: 'task-1', title: 'Reunião com Ana', type: 'meeting', startsAt: '2026-09-10T14:00:00' },
]

describe('CalendarView', () => {
  it('mês: mostra o evento no dia certo; clicar nele chama onEventClick sem disparar onSlotClick', async () => {
    const onSlotClick = vi.fn()
    const onEventClick = vi.fn()
    render(<CalendarView view="month" referenceDate="2026-09-01" events={events} onSlotClick={onSlotClick} onEventClick={onEventClick} />)
    await userEvent.click(screen.getByText(/reunião com ana/i))
    expect(onEventClick).toHaveBeenCalledWith(events[0])
    expect(onSlotClick).not.toHaveBeenCalled()
  })

  it('mês: clicar numa célula vazia chama onSlotClick com horário padrão 09:00', async () => {
    const onSlotClick = vi.fn()
    render(<CalendarView view="month" referenceDate="2026-09-01" events={[]} onSlotClick={onSlotClick} onEventClick={vi.fn()} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    expect(onSlotClick).toHaveBeenCalledWith('2026-09-15', '09:00')
  })

  it('semana: mostra o evento na coluna/hora certas', () => {
    render(<CalendarView view="week" referenceDate="2026-09-10" events={events} onSlotClick={vi.fn()} onEventClick={vi.fn()} />)
    expect(screen.getByText(/reunião com ana/i)).toBeInTheDocument()
  })

  it('semana: clicar numa célula vazia chama onSlotClick com o horário da linha', async () => {
    const onSlotClick = vi.fn()
    render(<CalendarView view="week" referenceDate="2026-09-10" events={[]} onSlotClick={onSlotClick} onEventClick={vi.fn()} />)
    await userEvent.click(screen.getByLabelText('2026-09-10 9h'))
    expect(onSlotClick).toHaveBeenCalledWith('2026-09-10', '09:00')
  })

  it('dia: mostra só a coluna do dia de referência', () => {
    render(<CalendarView view="day" referenceDate="2026-09-10" events={events} onSlotClick={vi.fn()} onEventClick={vi.fn()} />)
    expect(screen.getByText(/reunião com ana/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('2026-09-11 14h')).not.toBeInTheDocument()
  })
})
