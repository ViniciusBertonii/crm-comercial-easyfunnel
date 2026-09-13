'use client'

import { useState } from 'react'

type Member = { userId: string; name: string | null; email: string | null }

function memberLabel(member: Member): string {
  return member.name ?? member.email ?? 'Sem nome'
}

export function TeamMembersPanel({
  team, orgMembers, onAddMember, onRemoveMember,
}: {
  team: { id: string; name: string; members: Member[] }
  orgMembers: Member[]
  onAddMember: (userId: string) => void
  onRemoveMember: (userId: string) => void
}) {
  const [selected, setSelected] = useState('')
  const memberIds = new Set(team.members.map((m) => m.userId))
  const available = orgMembers.filter((m) => !memberIds.has(m.userId))

  return (
    <div className="mt-3 border-t border-linha pt-3">
      <ul className="divide-y divide-linha">
        {team.members.map((member) => (
          <li key={member.userId} className="flex items-center justify-between py-1.5 text-sm">
            <span>{memberLabel(member)}</span>
            <button
              type="button" onClick={() => onRemoveMember(member.userId)}
              className="text-xs text-texto-suave hover:text-alerta"
            >
              Remover
            </button>
          </li>
        ))}
        {team.members.length === 0 && (
          <li className="py-1.5 text-sm text-texto-suave">Nenhum membro nesta equipe.</li>
        )}
      </ul>

      {available.length > 0 ? (
        <div className="mt-3 flex items-center gap-2">
          <select
            aria-label="Adicionar membro à equipe"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="flex-1 rounded-md border border-linha px-2 py-1.5 text-sm"
          >
            <option value="">Selecione um membro…</option>
            {available.map((member) => (
              <option key={member.userId} value={member.userId}>{memberLabel(member)}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selected}
            onClick={() => { onAddMember(selected); setSelected('') }}
            className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
          >
            Adicionar
          </button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-texto-suave">Todos os membros da organização já estão nesta equipe.</p>
      )}
    </div>
  )
}
