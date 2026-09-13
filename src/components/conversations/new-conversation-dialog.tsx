'use client'

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { CHANNEL_ORDER, CHANNEL_LABELS, type ConversationChannel } from '@/lib/conversations'

export type NewConversationSubject = { type: 'lead' | 'contact'; id: string; name: string }

export type InboxSubjectSearchResult = { id: string; name: string; kind: 'contact' | 'lead' }

const SEARCH_DEBOUNCE_MS = 300

export function NewConversationDialog({
  open, onOpenChange, onSearch, onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSearch: (
    query: string,
  ) => Promise<{ ok: true; data: InboxSubjectSearchResult[] } | { ok: false; message: string }>
  onCreate: (input: {
    subjectType: 'lead' | 'contact'; subjectId: string; channel: ConversationChannel
  }) => Promise<{ ok: true; id: string } | { ok: false; message: string }>
}) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<InboxSubjectSearchResult[]>([])
  const [selected, setSelected] = useState<NewConversationSubject | null>(null)
  const [channel, setChannel] = useState<ConversationChannel>('whatsapp')
  const [error, setError] = useState('')
  const [searchError, setSearchError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Busca sob demanda conforme o usuário digita, com debounce — não busca de novo depois que já
  // escolheu um sujeito (o termo vira só o rótulo exibido no campo).
  //
  // Achado 4 da fix wave final da 8.4: guarda de resposta obsoleta. Sem o `cancelled`, uma
  // resposta lenta da busca por "ab" podia chegar DEPOIS da resposta rápida de "abc" e
  // sobrescrever `results`/`searchError` com dado de um termo que o usuário já não digitou mais.
  // O cleanup do efeito (disparado tanto por `term` mudar de novo quanto pelo dialog fechar)
  // marca a resposta em voo como obsoleta antes dela aplicar qualquer setState.
  useEffect(() => {
    if (selected) return
    const trimmed = term.trim()
    if (trimmed === '') { setResults([]); setSearchError(''); return }
    let cancelled = false
    const timer = setTimeout(() => {
      onSearch(trimmed).then((result) => {
        if (cancelled) return
        // `{ ok: false }` não pode ser engolido em silêncio — mesma classe de bug já corrigida
        // na fix wave da Fase 5 (handleToggleFavorite) e na Task 12 da Sub-fase 8.3.
        if (result.ok) { setResults(result.data); setSearchError('') }
        else { setResults([]); setSearchError(result.message) }
      })
    }, SEARCH_DEBOUNCE_MS)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [term, selected, onSearch])

  useEffect(() => {
    if (!open) {
      setTerm('')
      setResults([])
      setSelected(null)
      setError('')
      setSearchError('')
    }
  }, [open])

  function handlePick(result: InboxSubjectSearchResult) {
    setSelected({ type: result.kind, id: result.id, name: result.name })
    setTerm(result.name)
    setResults([])
  }

  function handleTermChange(value: string) {
    setTerm(value)
    setSearchError('')
    if (selected) setSelected(null)
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!selected) { setError('Escolha um contato ou lead.'); return }
    setSubmitting(true)
    const result = await onCreate({ subjectType: selected.type, subjectId: selected.id, channel })
    setSubmitting(false)
    if (!result.ok) { setError(result.message); return }
    setError('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Nova conversa</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <label htmlFor="nc-subject" className="block text-xs text-texto-suave">Contato ou lead</label>
            <input
              id="nc-subject" type="text" value={term} autoComplete="off"
              onChange={(e) => handleTermChange(e.target.value)}
              placeholder="Digite para buscar…"
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            />
            {!selected && results.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full rounded-md border border-linha bg-superficie text-sm shadow-sm">
                {results.map((r) => (
                  <li key={`${r.kind}:${r.id}`}>
                    <button
                      type="button"
                      onClick={() => handlePick(r)}
                      className="block w-full px-2 py-1.5 text-left hover:bg-superficie-2"
                    >
                      {r.name} {r.kind === 'lead' ? '(lead)' : ''}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searchError && <p className="mt-1 text-xs text-alerta">{searchError}</p>}
          </div>
          <div>
            <label htmlFor="nc-channel" className="block text-xs text-texto-suave">Canal</label>
            <select
              id="nc-channel" value={channel} onChange={(e) => setChannel(e.target.value as ConversationChannel)}
              className="w-full rounded-md border border-linha px-2 py-1.5 text-sm"
            >
              {CHANNEL_ORDER.map((ch) => <option key={ch} value={ch}>{CHANNEL_LABELS[ch]}</option>)}
            </select>
          </div>
          {error && <p className="text-xs text-alerta">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
            >
              {submitting ? 'Criando…' : 'Iniciar conversa'}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
