import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { NodeConfigDialog } from '@/components/automations/node-config-dialog'
import type { AutomationNode } from '@/lib/automation-graph'

describe('<NodeConfigDialog>', () => {
  it('edita e salva um nó de condição', () => {
    const node: AutomationNode = {
      id: 'c1', type: 'condition', position: { x: 0, y: 0 },
      data: { field: '', operator: 'equals', value: '' },
    }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/campo/i), { target: { value: 'record.value' } })
    fireEvent.change(screen.getByLabelText(/operador/i), { target: { value: 'gt' } })
    fireEvent.change(screen.getByLabelText(/valor/i), { target: { value: '5000' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))

    expect(onSave).toHaveBeenCalledWith({ field: 'record.value', operator: 'gt', value: '5000' })
  })

  it('edita e salva um nó de ação, trocando o tipo de ação', () => {
    const node: AutomationNode = {
      id: 'a1', type: 'action', position: { x: 0, y: 0 },
      data: { actionType: 'create_task', params: {} },
    }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/^ação$/i), { target: { value: 'add_tag' } })
    fireEvent.change(screen.getByLabelText(/id da tag/i), { target: { value: 'tag-123' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))

    expect(onSave).toHaveBeenCalledWith({ actionType: 'add_tag', params: { tagId: 'tag-123' } })
  })

  it('chama onClose ao cancelar', () => {
    const node: AutomationNode = { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: {} } }
    const onClose = vi.fn()
    render(<NodeConfigDialog node={node} onClose={onClose} onSave={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }))
    expect(onClose).toHaveBeenCalled()
  })
})
