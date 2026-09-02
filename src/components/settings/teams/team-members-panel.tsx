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
    <div className="mt-3 border-t border-gray-100 pt-3">
      <ul className="divide-y divide-gray-100">
        {team.members.map((member) => (
          <li key={member.userId} className="flex items-center justify-between py-1.5 text-sm">
            <span>{memberLabel(member)}</span>
            <button
              type="button" onClick={() => onRemoveMember(member.userId)}
              className="text-xs text-gray-400 hover:text-danger-600"
            >
              Remover
            </button>
          </li>
        ))}
        {team.members.length === 0 && (
          <li className="py-1.5 text-sm text-gray-400">Nenhum membro nesta equipe.</li>
        )}
      </ul>

      {available.length > 0 ? (
        <div className="mt-3 flex items-center gap-2">
          <select
            aria-label="Adicionar membro à equipe"
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            className="flex-1 rounded-md border border-gray-200 px-2 py-1.5 text-sm"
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
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
          >
            Adicionar
          </button>
        </div>
      ) : (
        <p className="mt-3 text-xs text-gray-400">Todos os membros da organização já estão nesta equipe.</p>
      )}
    </div>
  )
}
