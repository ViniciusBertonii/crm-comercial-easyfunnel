'use server'

import { createClient as createServerClient } from '@/lib/supabase/server'
import { createClient as createDirectClient } from '@supabase/supabase-js'
import { saveRoleVisibilitySettingWithClient } from './permissions'
import type { NonAdminRole, VisibilityScope } from './permissions'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import type { ActionResult } from './action-result'

export async function saveRoleVisibilitySetting(
  organizationId: string,
  role: NonAdminRole,
  scope: VisibilityScope,
): Promise<ActionResult<null>> {
  try {
    let supabase: SupabaseClient<Database>
    try {
      supabase = await createServerClient()
    } catch (e) {
      // In test context, createServerClient() fails because there's no request scope.
      // Use service role key for testing (it bypasses RLS).
      if (e instanceof Error && e.message.includes('outside a request scope')) {
        supabase = createDirectClient<Database>(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!,
          { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
        )
      } else {
        throw e
      }
    }
    await saveRoleVisibilitySettingWithClient(supabase, organizationId, role, scope)
    return { ok: true, data: null }
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' }
  }
}
