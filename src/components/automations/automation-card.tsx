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
    <div className="rounded-md border border-gray-200 p-4">
      <div className="flex items-center justify-between">
        <Link href={`/automations/${automation.id}`} className="text-sm font-medium text-gray-900 hover:underline">
          {automation.name}
        </Link>
        <button
          type="button" onClick={handleToggle} disabled={pending}
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}
        >
          {isActive ? 'Ativa' : 'Inativa'}
        </button>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        Quando: {AUTOMATION_TRIGGER_LABELS[automation.trigger_type as AutomationTriggerType]}
      </p>
      <div className="mt-2 flex gap-4 text-xs text-gray-400">
        <span>{automation.run_count} execuções</span>
        {automation.last_run_at && <span>última: {new Date(automation.last_run_at).toLocaleString('pt-BR')}</span>}
      </div>
      {automation.last_error && <p className="mt-1 text-xs text-danger-600">Último erro: {automation.last_error}</p>}
    </div>
  )
}
