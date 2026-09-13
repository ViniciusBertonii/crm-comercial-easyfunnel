'use client'

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'

export function TeamFormDialog({
  open, onOpenChange, title, submitLabel, initialName = '', onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  submitLabel: string
  initialName?: string
  onSubmit: (name: string) => Promise<{ ok: true } | { ok: false; message: string }>
}) {
  const [name, setName] = useState(initialName)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      setName(initialName)
      setError('')
    }
  }, [open, initialName])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('Informe um nome para a equipe.')
      return
    }
    setSubmitting(true)
    const result = await onSubmit(name.trim())
    setSubmitting(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="team-name" className="block text-xs text-texto-suave">Nome da equipe</label>
            <input
              id="team-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus
              className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            />
          </div>
          {error && <p className="text-xs text-alerta">{error}</p>}
          <DialogFooter>
            <button
              type="submit" disabled={submitting}
              className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50"
            >
              {submitting ? 'Salvando...' : submitLabel}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
