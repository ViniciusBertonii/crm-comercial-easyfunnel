// tests/unit/calendar-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarClient } from '@/app/(app)/calendar/calendar-client'

const createTask = vi.fn()
const updateTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
}))
const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: routerRefresh, push: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  events: [{ id: 'ev-1', taskId: 'task-1', title: 'Reunião com Ana', type: 'meeting' as const, startsAt: '2026-09-10T14:00:00' }],
  tasksById: { 'task-1': { title: 'Reunião com Ana', type: 'meeting' as const, priority: 'medium' as const, owner_id: null } },
  owners: [{ id: 'user-1', name: 'Ana' }],
  initialReferenceDate: '2026-09-01',
}

describe('CalendarClient', () => {
  it('clicar num slot vazio e submeter cria uma tarefa com a data/hora do slot', async () => {
    createTask.mockResolvedValue({ ok: true, data: { id: 'task-2' } })
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    await userEvent.type(screen.getByLabelText('Título'), 'Novo evento')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Novo evento', due_date: '2026-09-15', due_time: '09:00',
    })))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('clicar num evento existente abre a tarefa de origem para edição', async () => {
    updateTask.mockResolvedValue({ ok: true, data: {} })
    render(<CalendarClient {...baseProps} />)
    // getByText com string exata falha aqui: o botão do evento no `<CalendarView>` (Task 15)
    // concatena horário + título em nós de texto irmãos ("14:00 Reunião com Ana"), então o
    // texto do nó nunca é exatamente "Reunião com Ana" — confirmado empiricamente rodando
    // `screen.debug()` sobre o botão do evento. Regex casa por substring dentro do texto
    // combinado sem exigir mudança na implementação do CalendarView.
    await userEvent.click(screen.getByText(/Reunião com Ana/))
    expect(screen.getByLabelText('Título')).toHaveValue('Reunião com Ana')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith('task-1', expect.objectContaining({ title: 'Reunião com Ana' })))
  })

  it('alterna entre visualizações dia/semana/mês', async () => {
    render(<CalendarClient {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Mês', pressed: true })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Dia' }))
    expect(screen.getByRole('button', { name: 'Dia', pressed: true })).toBeInTheDocument()
  })

  it('clicar em dois slots vazios diferentes em sequência mostra os dados do alvo mais recente, não do primeiro', async () => {
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    expect(screen.getByLabelText('Título')).toHaveValue('')
    // Fecha o diálogo (botão "Close" do Radix Dialog) antes de clicar no próximo slot — clicar
    // direto em um elemento por trás do overlay não é possível nem na app real nem no teste
    // (Radix aplica pointer-events: none no restante da árvore enquanto o Dialog está aberto).
    // O ponto do teste não é o clique atravessar o overlay, é confirmar que fechar e reabrir o
    // `<TaskFormDialog>` para um alvo diferente não deixa o formulário preso ao estado interno
    // inicializado no primeiro clique (mesmo bug da Task 14, sem a prop `key` o componente
    // nunca desmonta entre um fechamento e outro).
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    await userEvent.click(screen.getByLabelText('2026-09-20'))
    await userEvent.type(screen.getByLabelText('Título'), 'Evento do dia 20')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Evento do dia 20', due_date: '2026-09-20', due_time: '09:00',
    })))
  })

  it('clicar em um slot vazio e depois em um evento existente mostra os dados do evento, não os do slot anterior', async () => {
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    expect(screen.getByLabelText('Título')).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    // getByText com string exata falha aqui: o botão do evento no `<CalendarView>` (Task 15)
    // concatena horário + título em nós de texto irmãos ("14:00 Reunião com Ana"), então o
    // texto do nó nunca é exatamente "Reunião com Ana" — confirmado empiricamente rodando
    // `screen.debug()` sobre o botão do evento. Regex casa por substring dentro do texto
    // combinado sem exigir mudança na implementação do CalendarView.
    await userEvent.click(screen.getByText(/Reunião com Ana/))
    await waitFor(() => expect(screen.getByLabelText('Título')).toHaveValue('Reunião com Ana'))
  })
})
