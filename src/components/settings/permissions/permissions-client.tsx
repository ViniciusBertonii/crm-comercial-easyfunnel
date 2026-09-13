'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { saveRoleVisibilitySetting } from '@/server/permissions.actions'

type NonAdminRole = 'gestor' | 'vendedor' | 'sdr' | 'visualizador'
type VisibilityScope = 'all' | 'team' | 'own'
type Setting = { role: NonAdminRole; scope: VisibilityScope }

const ROLE_LABELS: Record<NonAdminRole, string> = {
  gestor: 'Gestor', vendedor: 'Vendedor', sdr: 'SDR', visualizador: 'Visualizador',
}
const SCOPE_LABELS: Record<VisibilityScope, string> = {
  all: 'Todos', team: 'Equipe', own: 'Próprios',
}
const SCOPE_ORDER: VisibilityScope[] = ['all', 'team', 'own']

export function PermissionsClient({
  organizationId, settings, canEdit,
}: {
  organizationId: string
  settings: Setting[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [actionError, setActionError] = useState('')

  async function handleChange(role: NonAdminRole, scope: VisibilityScope) {
    const result = await saveRoleVisibilitySetting(organizationId, role, scope)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-texto-forte">Permissões</h1>
        <p className="text-sm text-texto-suave">
          Escolha quais registros (negócios, contatos, empresas, tarefas, atividades) cada papel
          enxerga. Administradores sempre veem tudo.
        </p>
      </div>

      {actionError && <p className="text-xs text-alerta">{actionError}</p>}

      <div className="space-y-3">
        {settings.map((s) => (
          <div key={s.role} className="flex items-center justify-between rounded-lg border border-linha p-4">
            <span className="text-sm font-medium text-texto-forte">{ROLE_LABELS[s.role]}</span>
            <select
              aria-label={`Visibilidade para ${ROLE_LABELS[s.role]}`}
              value={s.scope}
              disabled={!canEdit}
              onChange={(e) => handleChange(s.role, e.target.value as VisibilityScope)}
              className="rounded-md border border-linha px-3 py-1.5 text-sm disabled:opacity-50"
            >
              {SCOPE_ORDER.map((scope) => <option key={scope} value={scope}>{SCOPE_LABELS[scope]}</option>)}
            </select>
          </div>
        ))}
      </div>
    </div>
  )
}
