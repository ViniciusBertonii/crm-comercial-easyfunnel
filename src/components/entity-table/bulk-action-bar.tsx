'use client'

import { useState } from 'react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'

type Owner = { id: string; name: string }
type Tag = { id: string; name: string; color: string }

export function BulkActionBar({
  count, owners, tags, onUpdateOwner, onAddTag, onRemoveTag, onDelete, onClearSelection,
}: {
  count: number
  owners: Owner[]
  tags: Tag[]
  onUpdateOwner: (ownerId: string) => void
  onAddTag: (tagId: string) => void
  onRemoveTag: (tagId: string) => void
  onDelete: () => void
  onClearSelection: () => void
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)

  return (
    <div className="flex items-center gap-3 rounded-lg border border-linha bg-superficie px-4 py-2 text-sm shadow-sm">
      <span className="font-medium text-texto">{count} selecionados</span>

      <label className="flex items-center gap-1 text-texto-suave">
        Responsável
        <select
          aria-label="Trocar responsável"
          defaultValue=""
          onChange={(e) => e.target.value && onUpdateOwner(e.target.value)}
          className="rounded border border-linha px-1 py-0.5 text-xs"
        >
          <option value="" disabled>Selecionar...</option>
          {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>

      <label className="flex items-center gap-1 text-texto-suave">
        + Tag
        <select
          aria-label="Adicionar tag"
          defaultValue=""
          onChange={(e) => e.target.value && onAddTag(e.target.value)}
          className="rounded border border-linha px-1 py-0.5 text-xs"
        >
          <option value="" disabled>Selecionar...</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>

      <label className="flex items-center gap-1 text-texto-suave">
        - Tag
        <select
          aria-label="Remover tag"
          defaultValue=""
          onChange={(e) => e.target.value && onRemoveTag(e.target.value)}
          className="rounded border border-linha px-1 py-0.5 text-xs"
        >
          <option value="" disabled>Selecionar...</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>

      <button type="button" onClick={() => setConfirmOpen(true)} className="text-alerta hover:underline">
        Excluir
      </button>

      <button type="button" onClick={onClearSelection} className="ml-auto text-texto-suave hover:text-texto-suave">
        Limpar seleção
      </button>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir {count} registros?</DialogTitle>
            <DialogDescription>Esta ação não pode ser desfeita.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => { setConfirmOpen(false); onDelete() }}
              className="rounded-md bg-alerta px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-alerta/90"
            >
              Confirmar exclusão
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
