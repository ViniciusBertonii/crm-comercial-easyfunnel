import { MessagesSquare } from 'lucide-react'

export default function ConversationsPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-texto-suave">
      <MessagesSquare className="h-8 w-8" aria-hidden />
      <p className="text-sm">Selecione uma conversa à esquerda ou inicie uma nova.</p>
    </div>
  )
}
