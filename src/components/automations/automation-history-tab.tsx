import type { AutomationRunRow } from '@/server/automations'

const STATUS_LABELS: Record<string, string> = {
  success: 'Sucesso', error: 'Erro', blocked_depth: 'Bloqueado (profundidade)', skipped_duplicate: 'Duplicado (pulado)',
}

type RunPathStep = { node_id: string; action_type: string; result: string; detail?: string }

export function AutomationHistoryTab({ runs }: { runs: AutomationRunRow[] }) {
  if (runs.length === 0) {
    return <p className="p-6 text-sm text-texto-suave">Esta automação ainda não rodou.</p>
  }

  return (
    <div className="overflow-x-auto p-6">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-linha text-xs text-texto-suave">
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
              <tr key={run.id} className="border-b border-linha">
                <td className="py-2 pr-4 text-texto-suave">{new Date(run.created_at).toLocaleString('pt-BR')}</td>
                <td className="py-2 pr-4 text-texto">{run.record_type} · {run.record_id.slice(0, 8)}</td>
                <td className="py-2 pr-4">
                  <span className={run.status === 'success' ? 'text-texto-forte' : run.status === 'error' ? 'text-alerta' : 'text-texto-suave'}>
                    {STATUS_LABELS[run.status] ?? run.status}
                  </span>
                </td>
                <td className="py-2 text-texto-suave">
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
