import { createClient } from '@/lib/supabase/server'
import { listRoleVisibilitySettingsWithClient } from '@/server/permissions'
import { PermissionsClient } from '@/components/settings/permissions/permissions-client'

export default async function SettingsPermissionsPage() {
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
        <h1 className="text-lg font-semibold text-texto-forte">Permissões</h1>
        <p className="mt-2 text-sm text-texto-suave">Você não tem acesso a esta área.</p>
      </div>
    )
  }

  const organizationId = membership.organization_id
  const settings = await listRoleVisibilitySettingsWithClient(supabase, organizationId)

  return (
    <PermissionsClient organizationId={organizationId} settings={settings} canEdit={membership.role === 'admin'} />
  )
}
