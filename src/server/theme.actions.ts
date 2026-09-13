'use server'

import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { isTheme, THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from '@/lib/theme/theme'
import { setUserThemeWithClient } from './theme'
import type { ActionResult } from './action-result'

export async function setTheme(theme: Theme): Promise<ActionResult<Theme>> {
  if (!isTheme(theme)) return { ok: false, message: 'Tema inválido.' }
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, message: 'Sua sessão expirou. Entre de novo.' }
    await setUserThemeWithClient(supabase, user.id, theme)
    ;(await cookies()).set(THEME_COOKIE, theme, { path: '/', maxAge: THEME_COOKIE_MAX_AGE, sameSite: 'lax' })
    return { ok: true, data: theme }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
