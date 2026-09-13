'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { markNotificationRead, markAllNotificationsRead } from '@/server/notifications.actions'
import { NOTIFICATION_LABELS, resolveNotificationHref, type NotificationType } from '@/lib/notifications'
import type { NotificationRow } from '@/server/notifications'

export function NotificationsList({ initialNotifications }: { initialNotifications: NotificationRow[] }) {
  const router = useRouter()
  const [notifications, setNotifications] = useState(initialNotifications)
  const [onlyUnread, setOnlyUnread] = useState(false)
  const visible = onlyUnread ? notifications.filter((n) => !n.is_read) : notifications

  async function handleMarkRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)))
    await markNotificationRead(id)
  }

  async function handleMarkAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    await markAllNotificationsRead()
  }

  async function handleNotificationClick(n: NotificationRow) {
    await handleMarkRead(n.id)
    const href = resolveNotificationHref(n)
    if (href) router.push(href)
  }

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-texto-forte">Notificações</h1>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm text-texto-suave">
            <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} />
            Só não lidas
          </label>
          <button type="button" onClick={handleMarkAllRead} className="text-sm text-destaque hover:underline">
            Marcar todas como lidas
          </button>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-texto-suave">Nenhuma notificação por aqui.</p>
      ) : (
        <ul className="divide-y divide-linha">
          {visible.map((n) => (
            <li key={n.id} className="flex items-center justify-between py-3">
              <button type="button" onClick={() => handleNotificationClick(n)} className="text-left">
                <p className={n.is_read ? 'text-sm text-texto-suave' : 'text-sm font-medium text-texto-forte'}>{n.title}</p>
                <p className="text-xs text-texto-suave">
                  {NOTIFICATION_LABELS[n.type as NotificationType]} · {new Date(n.created_at).toLocaleString('pt-BR')}
                </p>
              </button>
              {!n.is_read && (
                <button type="button" onClick={() => handleMarkRead(n.id)} className="text-xs text-destaque hover:underline">
                  Marcar como lida
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
