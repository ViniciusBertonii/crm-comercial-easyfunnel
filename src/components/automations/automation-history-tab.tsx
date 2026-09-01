import type { AutomationRunRow } from '@/server/automations'

const STATUS_LABELS: Record<string, string> = {
  success: 'Sucesso', error: 'Erro', blocked_depth: 'Bloqueado (profundidade)', skipped_duplicate: 'Duplicado (pulado)',
}

type RunPathStep = { node_id: string; action_type: string; result: string; detail?: string }

export function AutomationHistoryTab({ runs }: { runs: AutomationRunRow[] }) {
  if (runs.length === 0) {
    return <p className="p-6 text-sm text-gray-500">Esta automação ainda não rodou.</p>
  }

  return (
    <div className="overflow-x-auto p-6">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-xs text-gray-500">
            <th className="pb-2 pr-4">Quando</th>
            <th className="pb-2 pr-4">Registro</th>
            <th className="pb-2 pr-4">Status</th>
            <th className="pb-2">Ações</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => {
            const path = run.path as unknown as RunPathStep[]
            return (
              <tr key={run.id} className="border-b border-gray-100">
                <td className="py-2 pr-4 text-gray-500">{new Date(run.created_at).toLocaleString('pt-BR')}</td>
                <td className="py-2 pr-4 text-gray-700">{run.record_type} · {run.record_id.slice(0, 8)}</td>
                <td className="py-2 pr-4">
                  <span className={run.status === 'success' ? 'text-emerald-600' : run.status === 'error' ? 'text-danger-600' : 'text-gray-500'}>
                    {STATUS_LABELS[run.status] ?? run.status}
                  </span>
                </td>
                <td className="py-2 text-gray-500">
                  {path.map((step) => (
                    <span key={step.node_id} className="mr-2">
                      {step.action_type} ({step.result}{step.detail ? `: ${step.detail}` : ''})
                    </span>
                  ))}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
