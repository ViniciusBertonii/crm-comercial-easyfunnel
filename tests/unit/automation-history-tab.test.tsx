import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AutomationHistoryTab } from '@/components/automations/automation-history-tab'
import type { AutomationRunRow } from '@/server/automations'

describe('<AutomationHistoryTab>', () => {
  it('mostra mensagem quando não há execuções', () => {
    render(<AutomationHistoryTab runs={[]} />)
    expect(screen.getByText(/ainda não rodou/i)).toBeInTheDocument()
  })

  it('lista execuções com status e caminho percorrido', () => {
    const runs = [
      {
        id: 'r1', organization_id: 'org-1', automation_id: 'auto-1', job_id: 'job-1',
        record_type: 'lead', record_id: '12345678-aaaa-bbbb-cccc-000000000000',
        root_event_id: 'root-1', status: 'success',
        path: [{ node_id: 'a1', action_type: 'create_task', result: 'success' }],
        error: null, created_at: '2026-09-01T10:00:00Z',
      },
      {
        id: 'r2', organization_id: 'org-1', automation_id: 'auto-1', job_id: 'job-2',
        record_type: 'deal', record_id: '87654321-aaaa-bbbb-cccc-000000000000',
        root_event_id: 'root-2', status: 'error',
        path: [{ node_id: 'a1', action_type: 'add_tag', result: 'error', detail: 'Tag não encontrada' }],
        error: 'Tag não encontrada', created_at: '2026-09-01T11:00:00Z',
      },
    ] as unknown as AutomationRunRow[]
    render(<AutomationHistoryTab runs={runs} />)
    expect(screen.getByText('Sucesso')).toBeInTheDocument()
    expect(screen.getByText('Erro')).toBeInTheDocument()
    expect(screen.getByText(/tag não encontrada/i)).toBeInTheDocument()
  })
})
