'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  createTeam, renameTeam, deleteTeam, addTeamMember, removeTeamMember,
} from '@/server/teams.actions'
import { TeamFormDialog } from '@/components/settings/teams/team-form-dialog'
import { TeamMembersPanel } from '@/components/settings/teams/team-members-panel'

type Member = { userId: string; name: string | null; email: string | null }
type Team = { id: string; name: string; members: Member[] }

type DialogState = { mode: 'create' } | { mode: 'rename'; team: Team } | null

export function TeamsClient({
  organizationId, teams, orgMembers,
}: {
  organizationId: string
  teams: Team[]
  orgMembers: Member[]
}) {
  const router = useRouter()
  const [actionError, setActionError] = useState('')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null)

  async function handleSubmitTeam(name: string) {
    const result = dialog?.mode === 'rename'
      ? await renameTeam(dialog.team.id, name)
      : await createTeam(organizationId, name)
    if (!result.ok) return { ok: false as const, message: result.message }
    setActionError('')
    router.refresh()
    return { ok: true as const }
  }

  async function handleDelete(team: Team) {
    if (!window.confirm(`Excluir a equipe "${team.name}"? Esta ação não pode ser desfeita.`)) return
    const result = await deleteTeam(team.id)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleAddMember(teamId: string, userId: string) {
    const result = await addTeamMember(teamId, userId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleRemoveMember(teamId: string, userId: string) {
    const result = await removeTeamMember(teamId, userId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section>
        <div className="mb-3 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-texto-forte">Equipes</h1>
            <p className="text-sm text-texto-suave">
              Agrupe vendedores em equipes para filtrar relatórios e organizar a operação.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDialog({ mode: 'create' })}
            className="shrink-0 rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90"
          >
            Nova equipe
          </button>
        </div>

        {actionError && <p className="mb-3 text-xs text-alerta">{actionError}</p>}

        <div className="space-y-3">
          {teams.map((team) => {
            const count = team.members.length
            const expanded = expandedTeamId === team.id
            return (
              <div key={team.id} className="rounded-lg border border-linha p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-texto-forte">{team.name}</h2>
                    <p className="text-xs text-texto-suave">{count === 1 ? '1 membro' : `${count} membros`}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setExpandedTeamId(expanded ? null : team.id)}
                      className="font-medium text-destaque hover:text-destaque/80"
                    >
                      {expanded ? 'Ocultar membros' : 'Gerenciar membros'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDialog({ mode: 'rename', team })}
                      className="text-texto-suave hover:text-texto-suave"
                    >
                      Renomear
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(team)}
                      className="text-texto-suave hover:text-alerta"
                    >
                      Excluir
                    </button>
                  </div>
                </div>

                {expanded && (
                  <TeamMembersPanel
                    team={team}
                    orgMembers={orgMembers}
                    onAddMember={(userId) => handleAddMember(team.id, userId)}
                    onRemoveMember={(userId) => handleRemoveMember(team.id, userId)}
                  />
                )}
              </div>
            )
          })}

          {teams.length === 0 && (
            <p className="rounded-lg border border-dashed border-linha p-4 text-sm text-texto-suave">
              Nenhuma equipe cadastrada ainda.
            </p>
          )}
        </div>
      </section>

      <TeamFormDialog
        open={dialog !== null}
        onOpenChange={(open) => { if (!open) setDialog(null) }}
        title={dialog?.mode === 'rename' ? 'Renomear equipe' : 'Nova equipe'}
        submitLabel={dialog?.mode === 'rename' ? 'Salvar' : 'Criar equipe'}
        initialName={dialog?.mode === 'rename' ? dialog.team.name : ''}
        onSubmit={handleSubmitTeam}
      />
    </div>
  )
}
