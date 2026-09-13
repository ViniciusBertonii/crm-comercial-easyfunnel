'use client'

import { useState } from 'react'
import { AutomationEditor } from '@/components/automations/automation-editor'
import { AutomationHistoryTab } from '@/components/automations/automation-history-tab'
import type { AutomationRow, AutomationRunRow } from '@/server/automations'

export function AutomationDetailClient({
  automation, initialRuns, teams = [],
}: { automation: AutomationRow; initialRuns: AutomationRunRow[]; teams?: { id: string; name: string }[] }) {
  const [tab, setTab] = useState<'editor' | 'history'>('editor')

  return (
    <div>
      <div className="flex gap-2 border-b border-linha px-4">
        <button
          type="button" onClick={() => setTab('editor')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === 'editor' ? 'border-destaque text-destaque' : 'border-transparent text-texto-suave'}`}
        >
          Editor
        </button>
        <button
          type="button" onClick={() => setTab('history')}
          className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === 'history' ? 'border-destaque text-destaque' : 'border-transparent text-texto-suave'}`}
        >
          Histórico
        </button>
      </div>
      {tab === 'editor' ? <AutomationEditor automation={automation} teams={teams} /> : <AutomationHistoryTab runs={initialRuns} />}
    </div>
  )
}
