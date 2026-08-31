// tests/unit/tasks-list-client.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TasksListClient } from '@/app/(app)/tasks/tasks-list-client'

const createTask = vi.fn()
const updateTask = vi.fn()
const deleteTask = vi.fn()
const completeTask = vi.fn()
const rescheduleTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
  deleteTask: (...args: unknown[]) => deleteTask(...args),
  completeTask: (...args: unknown[]) => completeTask(...args),
  rescheduleTask: (...args: unknown[]) => rescheduleTask(...args),
}))
let searchParamsValue = new URLSearchParams()
const routerRefresh = vi.fn()
const routerReplace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: vi.fn(), replace: routerReplace }),
  useSearchParams: () => searchParamsValue,
  usePathname: () => '/tasks',
}))

const baseProps = {
  organizationId: 'org-1',
  tasks: [
    {
      id: 'task-1', title: 'Ligar para Ana', type: 'call' as const, priority: 'high' as const, status: 'pending' as const,
      due_date: '2020-01-01', due_time: null, owner_id: null,
      contact: null, company: null, deal: null, lead: null,
    },
  ],
  owners: [{ id: 'user-1', name: 'Ana' }],
  pipelines: [{ id: 'pipe-1', name: 'Vendas' }],
}

describe('TasksListClient', () => {
  it('agrupa a tarefa atrasada no bucket "Atrasadas"', () => {
    render(<TasksListClient {...baseProps} />)
    expect(screen.getByText('Atrasadas')).toBeInTheDocument()
    expect(screen.getByText('Ligar para Ana')).toBeInTheDocument()
  })

  it('criar uma nova tarefa chama createTask', async () => {
    createTask.mockResolvedValue({ ok: true, data: { id: 'task-2' } })
    render(<TasksListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /nova tarefa/i }))
    await userEvent.type(screen.getByLabelText('Título'), 'Nova tarefa')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({ title: 'Nova tarefa' })))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('concluir uma tarefa chama completeTask com o id certo', async () => {
    completeTask.mockResolvedValue({ ok: true, data: {} })
    render(<TasksListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /concluir/i }))
    await userEvent.click(screen.getByRole('button', { name: /^concluir$/i }))
    await waitFor(() => expect(completeTask).toHaveBeenCalledWith('task-1', '', ''))
  })

  it('excluir uma tarefa pede confirmação e chama deleteTask', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deleteTask.mockResolvedValue({ ok: true, data: null })
    render(<TasksListClient {...baseProps} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir/i }))
    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith('task-1'))
  })

  it('editar tarefas diferentes sempre mostra os dados da tarefa certa (remonta o formulário)', async () => {
    const twoTasksProps = {
      ...baseProps,
      tasks: [
        baseProps.tasks[0],
        {
          id: 'task-2', title: 'Enviar proposta', type: 'email' as const, priority: 'medium' as const, status: 'pending' as const,
          due_date: '2020-01-02', due_time: null, owner_id: null,
          contact: null, company: null, deal: null, lead: null,
        },
      ],
    }
    render(<TasksListClient {...twoTasksProps} />)

    const editButtons = screen.getAllByRole('button', { name: /^editar$/i })
    expect(editButtons).toHaveLength(2)

    // Abre a edição da primeira tarefa ("Ligar para Ana") e confirma o pré-preenchimento.
    await userEvent.click(editButtons[0])
    expect(screen.getByLabelText('Título')).toHaveValue('Ligar para Ana')

    // Fecha o diálogo (sem salvar) e abre a edição da segunda tarefa ("Enviar proposta").
    // Sem a prop `key` em <TaskFormDialog>, o `useState` interno não reinicializa e o campo
    // continuaria mostrando "Ligar para Ana" em vez do título real da tarefa 2.
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getAllByRole('button', { name: /^editar$/i })[1])
    expect(screen.getByLabelText('Título')).toHaveValue('Enviar proposta')
  })

  // Achado 1 da revisão final da Fase 3: editar uma tarefa mostrava "Data"/"Horário" em branco e
  // editáveis mesmo quando a tarefa já tinha due_date/due_time — `updateTask` descarta esses
  // campos por desenho (reagendar é só via RPC `reschedule_task`), então salvar parecia reagendar
  // sem reagendar de fato. Confirma que o modo edição mostra os valores reais e desabilita os
  // campos, apontando para a ação correta.
  it('editar uma tarefa com due_date/due_time mostra os valores reais e desabilita os campos', async () => {
    const taskWithDueTime = {
      ...baseProps,
      tasks: [{ ...baseProps.tasks[0], due_date: '2026-09-10', due_time: '14:00:00' }],
    }
    render(<TasksListClient {...taskWithDueTime} />)
    await userEvent.click(screen.getByRole('button', { name: /^editar$/i }))
    expect(screen.getByLabelText('Data')).toHaveValue('2026-09-10')
    expect(screen.getByLabelText('Data')).toBeDisabled()
    expect(screen.getByLabelText('Horário')).toHaveValue('14:00')
    expect(screen.getByLabelText('Horário')).toBeDisabled()
  })

  it('abre o diálogo de criação automaticamente quando a URL tem ?new=1', () => {
    searchParamsValue = new URLSearchParams('new=1')
    render(<TasksListClient {...baseProps} />)
    expect(screen.getByText('Nova tarefa')).toBeInTheDocument()
    searchParamsValue = new URLSearchParams()
  })
})
