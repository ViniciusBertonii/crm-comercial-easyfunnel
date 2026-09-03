import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type NonAdminRole = 'gestor' | 'vendedor' | 'sdr' | 'visualizador'
export type VisibilityScope = 'all' | 'team' | 'own'
export type RoleVisibilitySetting = { role: NonAdminRole; scope: VisibilityScope }

const NON_ADMIN_ROLES: NonAdminRole[] = ['gestor', 'vendedor', 'sdr', 'visualizador']

export async function listRoleVisibilitySettingsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<RoleVisibilitySetting[]> {
  const { data, error } = await supabase
    .from('role_visibility_settings')
    .select('role, scope')
    .eq('organization_id', organizationId)
  if (error) throw new Error('Não foi possível carregar as configurações de visibilidade.')

  const configured = new Map((data ?? []).map((r) => [r.role, r.scope as VisibilityScope]))
  return NON_ADMIN_ROLES.map((role) => ({ role, scope: configured.get(role) ?? 'all' }))
}

export async function saveRoleVisibilitySettingWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  role: NonAdminRole,
  scope: VisibilityScope,
): Promise<void> {
  const { error } = await supabase
    .from('role_visibility_settings')
    .upsert({ organization_id: organizationId, role, scope }, { onConflict: 'organization_id,role' })
  if (error) throw new Error('Não foi possível salvar a configuração de visibilidade.')
}
