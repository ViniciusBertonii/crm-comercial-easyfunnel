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

/**
 * Escopo de visibilidade efetivo de quem está olhando — a MESMA fonte que a função SQL
 * `record_visible_to_current_user` (§39) consulta para decidir a RLS. Existe para que
 * relatórios e metas parem de manter uma segunda lista de papéis no código: qualquer
 * divergência entre as duas listas produzia número certo com rótulo errado (um gestor
 * restrito a 'own' via só os próprios negócios, mas o relatório dizia "organização toda").
 *
 * `admin` é isento por definição, igual à função SQL. Papel sem linha configurada cai em
 * 'all', também igual ao `coalesce(..., 'all')` da SQL — o padrão precisa ser o MESMO nos
 * dois lados, senão a divergência volta pela porta dos fundos.
 */
export async function resolveViewerVisibilityScopeWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  role: 'admin' | NonAdminRole,
): Promise<VisibilityScope> {
  if (role === 'admin') return 'all'

  const { data, error } = await supabase
    .from('role_visibility_settings')
    .select('scope')
    .eq('organization_id', organizationId)
    .eq('role', role)
    .maybeSingle()
  if (error) throw new Error('Não foi possível carregar a visibilidade do papel.')

  return (data?.scope as VisibilityScope | undefined) ?? 'all'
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
