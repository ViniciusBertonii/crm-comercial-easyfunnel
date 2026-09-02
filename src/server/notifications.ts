import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type NotificationRow = Database['public']['Tables']['notifications']['Row']

export async function listNotificationsForUserWithClient(
  supabase: SupabaseClient<Database>, options: { limit?: number; onlyUnread?: boolean } = {},
): Promise<NotificationRow[]> {
  let query = supabase.from('notifications').select('*').order('created_at', { ascending: false })
  if (options.onlyUnread) query = query.eq('is_read', false)
  if (options.limit) query = query.limit(options.limit)
  const { data, error } = await query
  if (error) throw new Error('Não foi possível carregar as notificações.')
  return data ?? []
}

export async function countUnreadNotificationsWithClient(supabase: SupabaseClient<Database>): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('is_read', false)
  if (error) throw new Error('Não foi possível contar as notificações não lidas.')
  return count ?? 0
}

export async function markNotificationReadWithClient(supabase: SupabaseClient<Database>, id: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id)
  if (error) throw new Error('Não foi possível marcar a notificação como lida.')
}

export async function markAllNotificationsReadWithClient(supabase: SupabaseClient<Database>): Promise<void> {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('is_read', false)
  if (error) throw new Error('Não foi possível marcar as notificações como lidas.')
}
