'use server'

import { createClient } from '@/lib/supabase/server'
import { saveRoleVisibilitySettingWithClient } from './permissions'
import type { NonAdminRole, VisibilityScope } from './permissions'
import type { ActionResult } from './action-result'

export async function saveRoleVisibilitySetting(
  organizationId: string,
  role: NonAdminRole,
  scope: VisibilityScope,
): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await saveRoleVisibilitySettingWithClient(supabase, organizationId, role, scope)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}
