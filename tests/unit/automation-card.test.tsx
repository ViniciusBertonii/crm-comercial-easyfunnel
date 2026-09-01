import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { AutomationCard } from '@/components/automations/automation-card'
import * as automationsActions from '@/server/automations.actions'
import type { AutomationRow } from '@/server/automations'

vi.mock('@/server/automations.actions', () => ({ toggleAutomationActive: vi.fn() }))

const automation = {
  id: 'auto-1', organization_id: 'org-1', name: 'Lead novo', description: null,
  trigger_type: 'lead_created', trigger_config: {}, graph: {}, is_active: true,
  run_count: 3, last_run_at: '2026-09-01T10:00:00Z', last_error: null, created_by: 'user-1',
  created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
} as unknown as AutomationRow

describe('<AutomationCard>', () => {
  beforeEach(() => vi.mocked(automationsActions.toggleAutomationActive).mockReset())

  it('mostra nome, gatilho legível e contagem de execuções', () => {
    render(<AutomationCard automation={automation} />)
    expect(screen.getByText('Lead novo')).toBeInTheDocument()
    expect(screen.getByText(/quando: lead criado/i)).toBeInTheDocument()
    expect(screen.getByText(/3 execuções/i)).toBeInTheDocument()
  })

  it('alterna ativo/inativo ao clicar no badge', async () => {
    vi.mocked(automationsActions.toggleAutomationActive).mockResolvedValue({
      ok: true, data: { ...automation, is_active: false },
    })
    render(<AutomationCard automation={automation} />)
    fireEvent.click(screen.getByRole('button', { name: /ativa/i }))
    await waitFor(() => expect(screen.getByRole('button', { name: /inativa/i })).toBeInTheDocument())
    expect(automationsActions.toggleAutomationActive).toHaveBeenCalledWith('auto-1', false)
  })

  it('mostra o último erro quando existe', () => {
    render(<AutomationCard automation={{ ...automation, last_error: 'Tag não encontrada' } as AutomationRow} />)
    expect(screen.getByText(/tag não encontrada/i)).toBeInTheDocument()
  })
})
