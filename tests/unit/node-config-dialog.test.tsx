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

  it('inclui o campo obrigatório sem default SQL ao trocar pra cada ação que exige um', () => {
    const node: AutomationNode = { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'create_task', params: {} } }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    // create_task: type já vem com default 'call' assim que a ação é selecionada (era o default
    // inicial do próprio node passado, então já está presente)
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))
    expect(onSave).toHaveBeenCalledWith({ actionType: 'create_task', params: { type: 'call' } })
  })

  it('reassign no modo round-robin salva memberIds como array a partir da lista separada por vírgula', () => {
    const node: AutomationNode = { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'reassign', params: { mode: 'fixed' } } }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/modo/i), { target: { value: 'round_robin' } })
    fireEvent.change(screen.getByLabelText(/ids dos membros/i), { target: { value: 'user-1, user-2 ,user-3' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))

    expect(onSave).toHaveBeenCalledWith({ actionType: 'reassign', params: { mode: 'round_robin', memberIds: ['user-1', 'user-2', 'user-3'] } })
  })

  it('reassign round-robin aceita um ID de equipe como alternativa à lista de membros', () => {
    const node: AutomationNode = { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'reassign', params: { mode: 'round_robin' } } }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/id da equipe/i), { target: { value: 'team-9' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))

    expect(onSave).toHaveBeenCalledWith({ actionType: 'reassign', params: { mode: 'round_robin', teamId: 'team-9' } })
  })

  it('log_activity salva activityType escolhido', () => {
    const node: AutomationNode = { id: 'a1', type: 'action', position: { x: 0, y: 0 }, data: { actionType: 'log_activity', params: { activityType: 'note' } } }
    const onSave = vi.fn()
    render(<NodeConfigDialog node={node} onClose={vi.fn()} onSave={onSave} />)

    fireEvent.change(screen.getByLabelText(/tipo de atividade/i), { target: { value: 'call' } })
    fireEvent.click(screen.getByRole('button', { name: /salvar nó/i }))

    expect(onSave).toHaveBeenCalledWith({ actionType: 'log_activity', params: { activityType: 'call' } })
  })
})
