import { createClient } from '@/lib/supabase/server'
import { listTeamsWithClient } from '@/server/teams'
import { TeamsClient } from '@/components/settings/teams/teams-client'

export default async function SettingsTeamsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships')
    .select('organization_id, role')
    .eq('user_id', user!.id)
    .order('created_at')
    .limit(1)
    .maybeSingle()

  if (!membership || (membership.role !== 'admin' && membership.role !== 'gestor')) {
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-lg font-semibold text-texto-forte">Equipes</h1>
        <p className="mt-2 text-sm text-texto-suave">Você não tem acesso a esta área.</p>
      </div>
    )
  }

  const organizationId = membership.organization_id
  const teams = await listTeamsWithClient(supabase, organizationId)

  const { data: membersRaw } = await supabase
    .from('memberships')
    .select('user_id, profiles(full_name, email)')
    .eq('organization_id', organizationId)

  const orgMembers = (membersRaw ?? []).map((m) => ({
    userId: m.user_id,
    name: m.profiles?.full_name ?? null,
    email: m.profiles?.email ?? null,
  }))

  return <TeamsClient organizationId={organizationId} teams={teams} orgMembers={orgMembers} />
}
