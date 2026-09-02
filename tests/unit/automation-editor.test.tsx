import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AutomationEditor } from '@/components/automations/automation-editor'
import * as automationsActions from '@/server/automations.actions'
import type { AutomationRow } from '@/server/automations'

vi.mock('@/server/automations.actions', () => ({ updateAutomation: vi.fn() }))

function makeAutomation(graph: unknown): AutomationRow {
  return {
    id: 'auto-1', organization_id: 'org-1', name: 'Teste', description: null,
    trigger_type: 'lead_created', trigger_config: {}, graph, is_active: true,
    run_count: 0, last_run_at: null, last_error: null, created_by: 'user-1',
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  } as unknown as AutomationRow
}

describe('<AutomationEditor>', () => {
  beforeEach(() => vi.mocked(automationsActions.updateAutomation).mockReset())

  it('adicionar um nó de condição sem ligar os ramos bloqueia o salvar com erro inline', async () => {
    const graph = { nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }
    render(<AutomationEditor automation={makeAutomation(graph)} />)

    fireEvent.click(screen.getByRole('button', { name: /\+ condição/i }))
    fireEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    // condição sem nenhum ramo conectado dispara os dois erros ("Sim" e "Não" não conectados) —
    // getAllByText porque ambos compartilham a substring "não tem uma saída".
    await waitFor(() => expect(screen.getAllByText(/não tem uma saída/i).length).toBeGreaterThan(0))
    expect(automationsActions.updateAutomation).not.toHaveBeenCalled()
  })

  it('adicionar um nó de ação sem ligá-lo ao gatilho bloqueia o salvar com erro de alcançabilidade', async () => {
    const graph = { nodes: [{ id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} }], edges: [] }
    render(<AutomationEditor automation={makeAutomation(graph)} />)

    fireEvent.click(screen.getByRole('button', { name: /\+ ação/i }))
    fireEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    await waitFor(() => expect(screen.getByText(/alcançável/i)).toBeInTheDocument())
    expect(automationsActions.updateAutomation).not.toHaveBeenCalled()
  })

  it('salva um grafo já válido chamando updateAutomation com o grafo atual', async () => {
    const graph = {
      nodes: [
        { id: 't', type: 'trigger', position: { x: 0, y: 0 }, data: {} },
        { id: 'a1', type: 'action', position: { x: 0, y: 100 }, data: { actionType: 'create_task', params: { title: 'X', dueInDays: 1 } } },
      ],
      edges: [{ id: 'e1', source: 't', target: 'a1' }],
    }
    vi.mocked(automationsActions.updateAutomation).mockResolvedValue({ ok: true, data: makeAutomation(graph) })
    render(<AutomationEditor automation={makeAutomation(graph)} />)

    fireEvent.click(screen.getByRole('button', { name: /^salvar$/i }))

    await waitFor(() => expect(automationsActions.updateAutomation).toHaveBeenCalledWith('auto-1', { graph }))
  })
})
