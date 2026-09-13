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
      className={`block border-b border-linha px-3 py-2.5 text-sm hover:bg-superficie-2 ${active ? 'bg-superficie-2' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`truncate ${data.unreadCount > 0 ? 'font-semibold text-texto-forte' : 'text-texto-forte'}`}>
          {data.subjectName}
        </span>
        <span className="shrink-0 text-xs text-texto-suave">
          {data.lastMessageAt ? formatRelativeTime(data.lastMessageAt) : ''}
        </span>
      </div>
      <div className="mt-0.5 flex items-center justify-between gap-2">
        <span className="truncate text-xs text-texto-suave">{data.lastMessagePreview ?? 'Sem mensagens ainda'}</span>
        {data.unreadCount > 0 && (
          <span
            aria-label={`${data.unreadCount} mensagens não lidas`}
            className="shrink-0 rounded-sm bg-destaque px-1.5 text-xs font-medium text-sobre-destaque"
          >
            {data.unreadCount}
          </span>
        )}
      </div>
      <div className="mt-1"><ChannelBadge channel={data.channel} /></div>
    </Link>
  )
}
