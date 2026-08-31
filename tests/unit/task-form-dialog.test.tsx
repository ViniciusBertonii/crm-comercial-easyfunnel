import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TaskFormDialog } from '@/components/tasks/task-form-dialog'

const owners = [{ id: 'user-1', name: 'Ana' }]

describe('TaskFormDialog', () => {
  it('exige um título antes de submeter', async () => {
    const onSubmit = vi.fn()
    render(<TaskFormDialog open owners={owners} onOpenChange={vi.fn()} onSubmit={onSubmit} />)
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    expect(await screen.findByText('Informe um título.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submete os valores preenchidos e fecha o diálogo', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: true })
    const onOpenChange = vi.fn()
    render(<TaskFormDialog open owners={owners} onOpenChange={onOpenChange} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByLabelText('Título'), 'Ligar para o cliente')
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'call')
    await userEvent.selectOptions(screen.getByLabelText('Prioridade'), 'high')
    // `userEvent.type` não é confiável em `<input type="date">`/`<input type="time">` no jsdom
    // (a simulação de digitação tecla-a-tecla não replica o comportamento real do browser nesses
    // tipos de input) — `fireEvent.change` seta o valor direto, que é como o resto da suíte deste
    // projeto ainda não testa esses inputs, mas é o padrão recomendado por Testing Library para
    // date/time no jsdom.
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-09-10' } })
    fireEvent.change(screen.getByLabelText('Horário'), { target: { value: '14:00' } })
    await userEvent.selectOptions(screen.getByLabelText('Responsável'), 'user-1')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Ligar para o cliente', type: 'call', priority: 'high', dueDate: '2026-09-10', dueTime: '14:00', ownerId: 'user-1',
    })))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('mostra o erro devolvido por onSubmit sem fechar o diálogo', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ ok: false, message: 'Falha ao salvar' })
    const onOpenChange = vi.fn()
    render(<TaskFormDialog open owners={owners} onOpenChange={onOpenChange} onSubmit={onSubmit} />)

    await userEvent.type(screen.getByLabelText('Título'), 'Tarefa qualquer')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))

    expect(await screen.findByText('Falha ao salvar')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('pré-preenche valores iniciais (modo edição)', () => {
    render(
      <TaskFormDialog
        open owners={owners} onOpenChange={vi.fn()} onSubmit={vi.fn()}
        initialValues={{ title: 'Reunião existente', type: 'meeting' }}
        title="Editar tarefa"
      />
    )
    expect(screen.getByText('Editar tarefa')).toBeInTheDocument()
    expect(screen.getByLabelText('Título')).toHaveValue('Reunião existente')
  })

  // Achado 1 da revisão final da Fase 3: editar uma tarefa que já tem due_date/due_time mostrava
  // os campos "Data"/"Horário" em branco e editáveis, mas `updateTask` (Task 9) descarta esses
  // campos por desenho — reagendar só acontece via RPC `reschedule_task`. Salvar parecia
  // reagendar sem reagendar de verdade. `dueFieldsDisabled` desabilita os dois campos e mostra os
  // valores reais (não em branco), com uma dica apontando para a ação correta.
  it('com dueFieldsDisabled, mostra os valores reais de data/horário mas desabilita os campos', () => {
    render(
      <TaskFormDialog
        open owners={owners} onOpenChange={vi.fn()} onSubmit={vi.fn()}
        initialValues={{ title: 'Reunião existente', type: 'meeting', dueDate: '2026-09-10', dueTime: '14:00' }}
        title="Editar tarefa"
        dueFieldsDisabled
      />
    )
    expect(screen.getByLabelText('Data')).toHaveValue('2026-09-10')
    expect(screen.getByLabelText('Data')).toBeDisabled()
    expect(screen.getByLabelText('Horário')).toHaveValue('14:00')
    expect(screen.getByLabelText('Horário')).toBeDisabled()
    expect(screen.getByText(/use a ação "Reagendar"/i)).toBeInTheDocument()
  })

  it('sem dueFieldsDisabled (padrão), os campos de data/horário continuam editáveis', () => {
    render(<TaskFormDialog open owners={owners} onOpenChange={vi.fn()} onSubmit={vi.fn()} />)
    expect(screen.getByLabelText('Data')).not.toBeDisabled()
    expect(screen.getByLabelText('Horário')).not.toBeDisabled()
  })
})
