import { CHANNEL_LABELS, CHANNEL_ICONS, type ConversationChannel } from '@/lib/conversations'

export function ChannelBadge({ channel }: { channel: ConversationChannel }) {
  const Icon = CHANNEL_ICONS[channel]
  return (
    <span className="inline-flex items-center gap-1 text-xs text-texto-suave">
      <Icon className="h-3 w-3" aria-hidden />
      {CHANNEL_LABELS[channel]}
    </span>
  )
}
