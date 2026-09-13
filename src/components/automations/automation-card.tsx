'use client'

import Link from 'next/link'
import { useState } from 'react'
import { toggleAutomationActive } from '@/server/automations.actions'
import { AUTOMATION_TRIGGER_LABELS, type AutomationTriggerType } from '@/lib/automation-graph'
import type { AutomationRow } from '@/server/automations'

export function AutomationCard({ automation }: { automation: AutomationRow }) {
  const [isActive, setIsActive] = useState(automation.is_active)
  const [pending, setPending] = useState(false)

  async function handleToggle() {
    setPending(true)
    const result = await toggleAutomationActive(automation.id, !isActive)
    setPending(false)
    if (result.ok) setIsActive(result.data.is_active)
  }

  return (
    <div className="rounded-md border border-linha p-4">
      <div className="flex items-center justify-between">
        <Link href={`/automations/${automation.id}`} className="text-sm font-medium text-texto-forte hover:underline">
          {automation.name}
        </Link>
        <button
          type="button" onClick={handleToggle} disabled={pending}
          className={`rounded-sm px-2 py-0.5 text-xs font-medium ${isActive ? 'bg-ok/10 text-texto-forte' : 'bg-superficie-2 text-texto-suave'}`}
        >
          {isActive ? 'Ativa' : 'Inativa'}
        </button>
      </div>
      <p className="mt-1 text-xs text-texto-suave">
        Quando: {AUTOMATION_TRIGGER_LABELS[automation.trigger_type as AutomationTriggerType]}
      </p>
      <div className="mt-2 flex gap-4 text-xs text-texto-suave">
        <span>{automation.run_count} execuções</span>
        {automation.last_run_at && <span>última: {new Date(automation.last_run_at).toLocaleString('pt-BR')}</span>}
      </div>
      {automation.last_error && <p className="mt-1 text-xs text-alerta">Último erro: {automation.last_error}</p>}
    </div>
  )
}
