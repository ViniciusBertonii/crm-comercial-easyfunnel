'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export function TaskCompleteDialog({
  open, onOpenChange, onComplete, onCreateNext,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onComplete: (result: string, observations: string) => Promise<{ ok: true } | { ok: false; message: string }>
  onCreateNext: () => void
}) {
  const [result, setResult] = useState('')
  const [observations, setObservations] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [completed, setCompleted] = useState(false)

  async function handleComplete() {
    setSubmitting(true)
    const outcome = await onComplete(result, observations)
    setSubmitting(false)
    if (!outcome.ok) { setError(outcome.message); return }
    setError('')
    setCompleted(true)
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) { setResult(''); setObservations(''); setCompleted(false); setError('') }
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Concluir tarefa</DialogTitle></DialogHeader>
        {!completed ? (
          <div className="space-y-3">
            <div>
              <label htmlFor="complete-result" className="block text-xs text-texto-suave">Resultado (opcional)</label>
              <input
                id="complete-result" value={result} onChange={(e) => setResult(e.target.value)}
                className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="complete-observations" className="block text-xs text-texto-suave">Observações (opcional)</label>
              <textarea
                id="complete-observations" value={observations} onChange={(e) => setObservations(e.target.value)}
                rows={2} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
              />
            </div>
            {error && <p className="text-xs text-alerta">{error}</p>}
            <DialogFooter>
              <button
                type="button" disabled={submitting} onClick={handleComplete}
                className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
              >
                {submitting ? 'Concluindo...' : 'Concluir'}
              </button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p className="text-texto">Tarefa concluída.</p>
            <DialogFooter>
              <button
                type="button" onClick={() => handleOpenChange(false)}
                className="rounded-md border border-linha px-3 py-1.5 text-sm text-texto hover:bg-superficie-2"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => { handleOpenChange(false); onCreateNext() }}
                className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90"
              >
                Criar próxima tarefa
              </button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
