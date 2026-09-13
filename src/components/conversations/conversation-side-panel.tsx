'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { assignConversation, setConversationStatus } from '@/server/conversations.actions'
import type { SidePanelData } from '@/lib/conversation-types'

export type { SidePanelData }

export function ConversationSidePanel({ data }: { data: SidePanelData }) {
  const router = useRouter()
  const [assigneeId, setAssigneeId] = useState(data.assigneeId ?? '')
  const [error, setError] = useState('')
  const subjectHref = data.subject.type === 'contact' ? `/contacts/${data.subject.id}` : `/leads/${data.subject.id}`

  return (
    <aside className="w-72 shrink-0 space-y-4 overflow-y-auto border-l border-linha p-4 text-sm">
      {error && <p className="text-xs text-alerta">{error}</p>}

      <div>
        <h2 className="font-semibold text-texto-forte">{data.subject.name}</h2>
        <p className="text-xs text-texto-suave">{data.subject.email ?? '—'} · {data.subject.phone ?? '—'}</p>
        <Link href={subjectHref} className="text-xs text-destaque hover:underline">
          Abrir {data.subject.type === 'contact' ? 'contato' : 'lead'}
        </Link>
      </div>

      <div>
        <label htmlFor="sp-assignee" className="block text-xs text-texto-suave">Responsável</label>
        <select
          id="sp-assignee" value={assigneeId}
          onChange={async (e) => {
            const value = e.target.value
            const result = await assignConversation(data.conversationId, value || null)
            if (!result.ok) { setError(result.message); return }
            setError('')
            setAssigneeId(value)
            router.refresh()
          }}
          className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
        >
          <option value="">Sem responsável</option>
          {data.owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </div>

      {data.tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {data.tags.map((t) => (
            <span key={t.id} className="rounded-sm px-2 py-0.5 text-xs" style={{ backgroundColor: `${t.color}22`, color: t.color }}>
              {t.name}
            </span>
          ))}
        </div>
      )}

      <div>
        <h3 className="mb-1 text-xs font-semibold text-texto">Negócios</h3>
        {data.deals.length === 0 ? (
          <p className="text-xs text-texto-suave">Nenhum negócio.</p>
        ) : (
          <ul className="space-y-1">
            {data.deals.map((d) => (
              <li key={d.id} className="text-xs">
                <Link href={`/deals/${d.id}`} className="text-texto-forte hover:underline">{d.title}</Link>
                <span className="ml-1 text-texto-suave">{d.stageName}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-1 text-xs font-semibold text-texto">Tarefas abertas</h3>
        {data.openTasks.length === 0 ? (
          <p className="text-xs text-texto-suave">Nenhuma tarefa aberta.</p>
        ) : (
          <ul className="space-y-1">
            {data.openTasks.map((k) => <li key={k.id} className="text-xs text-texto-forte">{k.title}</li>)}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={async () => {
          const next = data.status === 'open' ? 'closed' : 'open'
          const result = await setConversationStatus(data.conversationId, next)
          if (!result.ok) { setError(result.message); return }
          setError('')
          router.refresh()
        }}
        className="w-full rounded-md border border-linha px-2 py-1.5 text-xs text-texto hover:bg-superficie-2"
      >
        {data.status === 'open' ? 'Arquivar conversa' : 'Reabrir conversa'}
      </button>
    </aside>
  )
}
