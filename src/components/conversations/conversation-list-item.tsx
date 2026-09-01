import Link from 'next/link'
import { ChannelBadge } from './channel-badge'
import { formatRelativeTime } from '@/lib/dates'
import type { ConversationChannel } from '@/lib/conversations'

export type ConversationListItemData = {
  id: string
  subjectName: string
  channel: ConversationChannel
  lastMessagePreview: string | null
  lastMessageAt: string | null
  unreadCount: number
  assigneeName: string | null
}

export function ConversationListItem({
  data, href, active,
}: {
  data: ConversationListItemData
  href: string
  active: boolean
}) {
  return (
    <Link
      href={href}
      className={`block border-b border-gray-100 px-3 py-2.5 text-sm hover:bg-gray-50 ${active ? 'bg-gray-50' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`truncate ${data.unreadCount > 0 ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>
          {data.subjectName}
        </span>
        <span className="shrink-0 text-xs text-gray-400">
          {data.lastMessageAt ? formatRelativeTime(data.lastMessageAt) : ''}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2">
        <span className="truncate text-xs text-gray-500">{data.lastMessagePreview ?? 'Sem mensagens ainda'}</span>
        {data.unreadCount > 0 && (
          <span
            aria-label={`${data.unreadCount} mensagens não lidas`}
            className="shrink-0 rounded-full bg-accent px-1.5 text-xs font-medium text-white"
          >
            {data.unreadCount}
          </span>
        )}
      </div>
      <div className="mt-1"><ChannelBadge channel={data.channel} /></div>
    </Link>
  )
}
