import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { TriggerPickerDialog } from '@/components/automations/trigger-picker-dialog'

describe('<TriggerPickerDialog>', () => {
  it('lista os 9 gatilhos e mostra o campo idle_days só quando "Negócio parado" está selecionado', () => {
    render(<TriggerPickerDialog open onOpenChange={() => {}} onCreate={vi.fn()} />)
    expect(screen.getByRole('option', { name: 'Negócio ganho' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/dias parado/i)).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/gatilho/i), { target: { value: 'deal_idle' } })
    expect(screen.getByLabelText(/dias parado/i)).toBeInTheDocument()
  })

  it('chama onCreate com nome, triggerType e triggerConfig preenchidos', async () => {
    const onCreate = vi.fn().mockResolvedValue({ ok: true, id: 'new-id' })
    render(<TriggerPickerDialog open onOpenChange={() => {}} onCreate={onCreate} />)
    fireEvent.change(screen.getByLabelText(/nome/i), { target: { value: 'Minha automação' } })
    fireEvent.change(screen.getByLabelText(/gatilho/i), { target: { value: 'lead_created' } })
    fireEvent.click(screen.getByRole('button', { name: /criar/i }))
    await Promise.resolve()
    expect(onCreate).toHaveBeenCalledWith({ name: 'Minha automação', triggerType: 'lead_created', triggerConfig: {} })
  })
})
