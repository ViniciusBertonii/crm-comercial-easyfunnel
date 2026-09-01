import { createClient } from '@/lib/supabase/server'
import { listNotificationsForUserWithClient } from '@/server/notifications'
import { NotificationsList } from '@/components/notifications/notifications-list'

export default async function NotificationsPage() {
  const supabase = await createClient()
  const notifications = await listNotificationsForUserWithClient(supabase, { limit: 100 })
  return <NotificationsList initialNotifications={notifications} />
}
