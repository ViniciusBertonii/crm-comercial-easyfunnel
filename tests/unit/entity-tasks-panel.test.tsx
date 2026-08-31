import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EntityTasksPanel, type EntityOpenTask } from '@/components/tasks/entity-tasks-panel'

const tasks: EntityOpenTask[] = [{ id: 't1', title: 'Ligar para o cliente', type: 'call', due_date: '2026-09-10', due_time: '14:00:00' }]

describe('EntityTasksPanel', () => {
  it('mostra as tarefas abertas', () => {
    render(<EntityTasksPanel tasks={tasks} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    expect(screen.getByText(/ligar para o cliente/i)).toBeInTheDocument()
  })

  it('mostra estado vazio quando não há tarefas abertas', () => {
    render(<EntityTasksPanel tasks={[]} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    expect(screen.getByText('Nenhuma tarefa aberta.')).toBeInTheDocument()
  })

  it('clicar em "+ Tarefa" chama onCreateTask', async () => {
    const onCreateTask = vi.fn()
    render(<EntityTasksPanel tasks={[]} onCreateTask={onCreateTask} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Tarefa' }))
    expect(onCreateTask).toHaveBeenCalled()
  })

  it('clicar em "+ Atividade" chama onCreateActivity', async () => {
    const onCreateActivity = vi.fn()
    render(<EntityTasksPanel tasks={[]} onCreateTask={vi.fn()} onCreateActivity={onCreateActivity} onTaskClick={vi.fn()} onCompleteTask={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: '+ Atividade' }))
    expect(onCreateActivity).toHaveBeenCalled()
  })

  it('clicar no título da tarefa chama onTaskClick com o id', async () => {
    const onTaskClick = vi.fn()
    render(<EntityTasksPanel tasks={tasks} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={onTaskClick} onCompleteTask={vi.fn()} />)
    await userEvent.click(screen.getByText(/ligar para o cliente/i))
    expect(onTaskClick).toHaveBeenCalledWith('t1')
  })

  it('clicar em "Concluir" chama onCompleteTask com o id', async () => {
    const onCompleteTask = vi.fn()
    render(<EntityTasksPanel tasks={tasks} onCreateTask={vi.fn()} onCreateActivity={vi.fn()} onTaskClick={vi.fn()} onCompleteTask={onCompleteTask} />)
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    expect(onCompleteTask).toHaveBeenCalledWith('t1')
  })
})
