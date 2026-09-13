import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { parseTheme, type Theme } from '@/lib/theme/theme'

export async function getUserThemeWithClient(supabase: SupabaseClient<Database>, userId: string): Promise<Theme> {
  const { data, error } = await supabase.from('profiles').select('ui_theme').eq('id', userId).maybeSingle()
  if (error) console.error('[theme] leitura do tema falhou:', error)
  return parseTheme(data?.ui_theme)
}

export async function setUserThemeWithClient(
  supabase: SupabaseClient<Database>, userId: string, theme: Theme,
): Promise<void> {
  // `.select('id')` porque a RLS bloqueia em silêncio: sem linha devolvida, não houve escrita.
  const { data, error } = await supabase.from('profiles').update({ ui_theme: theme }).eq('id', userId).select('id')
  if (error || !data || data.length === 0) throw new Error('Não foi possível salvar o tema.')
}
