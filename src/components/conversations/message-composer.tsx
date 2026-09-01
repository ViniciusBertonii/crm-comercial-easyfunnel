'use client'

import { useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export function MessageComposer({
  onSend, onLogInbound,
}: {
  onSend: (body: string) => Promise<{ ok: boolean; message?: string }>
  onLogInbound: (body: string, sentAt: string) => Promise<{ ok: boolean; message?: string }>
}) {
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const [inboundBody, setInboundBody] = useState('')
  const [inboundAt, setInboundAt] = useState('')
  const [inboundOpen, setInboundOpen] = useState(false)

  async function handleSend(event: React.FormEvent) {
    event.preventDefault()
    if (!body.trim()) return
    setSending(true)
    const result = await onSend(body.trim())
    setSending(false)
    if (!result.ok) { setError(result.message ?? 'Não foi possível enviar.'); return }
    setError('')
    setBody('')
  }

  async function handleLogInbound(event: React.FormEvent) {
    event.preventDefault()
    if (!inboundBody.trim()) return
    const iso = inboundAt ? new Date(inboundAt).toISOString() : new Date().toISOString()
    const result = await onLogInbound(inboundBody.trim(), iso)
    if (!result.ok) { setError(result.message ?? 'Não foi possível registrar.'); return }
    setError('')
    setInboundBody(''); setInboundAt(''); setInboundOpen(false)
  }

  return (
    <div className="border-t border-gray-200 p-3">
      {error && <p className="mb-1 text-xs text-danger-600">{error}</p>}
      <form onSubmit={handleSend} className="flex items-end gap-2">
        <textarea
          value={body} onChange={(e) => setBody(e.target.value)}
          placeholder="Escreva uma resposta…" rows={2}
          className="flex-1 resize-none rounded-md border border-gray-200 px-3 py-2 text-sm"
        />
        <button
          type="submit" disabled={sending}
          className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {sending ? 'Enviando…' : 'Enviar'}
        </button>
      </form>
      <Popover open={inboundOpen} onOpenChange={setInboundOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="mt-2 text-xs text-gray-500 hover:text-gray-700 hover:underline">
            Registrar mensagem recebida
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72 space-y-2">
          <form onSubmit={handleLogInbound} className="space-y-2">
            <label htmlFor="inbound-body" className="block text-xs text-gray-500">Texto recebido</label>
            <textarea
              id="inbound-body" value={inboundBody} onChange={(e) => setInboundBody(e.target.value)} rows={2}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            />
            <label htmlFor="inbound-at" className="block text-xs text-gray-500">Quando (opcional)</label>
            <input
              id="inbound-at" type="datetime-local" value={inboundAt} onChange={(e) => setInboundAt(e.target.value)}
              className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-sm"
            />
            <button type="submit" className="rounded-md border border-gray-200 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50">
              Registrar
            </button>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  )
}
