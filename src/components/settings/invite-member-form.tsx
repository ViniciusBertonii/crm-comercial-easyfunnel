'use client'

import { useState, useTransition } from 'react'
import { inviteMember } from '@/server/invitations.actions'
import type { MembershipRole } from '@/server/invitations'

const ROLE_OPTIONS: { value: MembershipRole; label: string }[] = [
  { value: 'admin', label: 'Administrador' },
  { value: 'gestor', label: 'Gestor' },
  { value: 'vendedor', label: 'Vendedor' },
  { value: 'sdr', label: 'SDR' },
  { value: 'visualizador', label: 'Visualizador' },
]

export function InviteMemberForm({ organizationId }: { organizationId: string }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<MembershipRole>('vendedor')
  const [feedback, setFeedback] = useState('')
  const [isPending, startTransition] = useTransition()

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      try {
        await inviteMember(organizationId, email, role)
        setFeedback(`Convite enviado para ${email}.`)
        setEmail('')
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : 'Erro ao enviar convite.')
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2">
      <div className="flex-1">
        <label htmlFor="invite-email" className="mb-1 block text-xs text-gray-500">E-mail</label>
        <input id="invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm" />
      </div>

      <div>
        <label htmlFor="invite-role" className="mb-1 block text-xs text-gray-500">Função</label>
        <select id="invite-role" value={role} onChange={(e) => setRole(e.target.value as MembershipRole)} className="rounded-md border border-gray-200 px-3 py-1.5 text-sm">
          {ROLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      <button type="submit" disabled={isPending} className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
        {isPending ? 'Enviando...' : 'Convidar'}
      </button>

      {feedback && <p className="w-full text-xs text-gray-500">{feedback}</p>}
    </form>
  )
}
