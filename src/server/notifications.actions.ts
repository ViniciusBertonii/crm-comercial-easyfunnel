'use server'

import { createClient } from '@/lib/supabase/server'
import {
  listNotificationsForUserWithClient, markNotificationReadWithClient, markAllNotificationsReadWithClient,
  type NotificationRow,
} from './notifications'
import type { ActionResult } from './action-result'

export async function listNotificationsForUser(
  options?: { limit?: number; onlyUnread?: boolean },
): Promise<ActionResult<NotificationRow[]>> {
  try {
    const supabase = await createClient()
    const data = await listNotificationsForUserWithClient(supabase, options)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function markNotificationRead(id: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await markNotificationReadWithClient(supabase, id)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function markAllNotificationsRead(): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await markAllNotificationsReadWithClient(supabase)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
