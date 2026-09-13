'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

type Tag = { id: string; name: string; color: string }

export function TagPicker({
  availableTags, attachedTagIds, onAttach, onDetach, onCreateTag,
}: {
  availableTags: Tag[]
  attachedTagIds: string[]
  onAttach: (tagId: string) => void
  onDetach: (tagId: string) => void
  onCreateTag: (name: string) => Promise<Tag>
}) {
  const [query, setQuery] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const attached = availableTags.filter((t) => attachedTagIds.includes(t.id))
  const matches = availableTags.filter(
    (t) => !attachedTagIds.includes(t.id) && t.name.toLowerCase().includes(query.toLowerCase())
  )
  const exactMatch = availableTags.some((t) => t.name.toLowerCase() === query.trim().toLowerCase())

  async function handleCreate() {
    const name = query.trim()
    if (!name) return
    setCreateError(null)
    try {
      const tag = await onCreateTag(name)
      onAttach(tag.id)
      setQuery('')
    } catch {
      setCreateError('Não foi possível criar a tag.')
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {attached.map((tag) => (
        <span
          key={tag.id}
          className="inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-medium text-sobre-etiqueta"
          style={{ backgroundColor: tag.color }}
        >
          {tag.name}
          <button type="button" aria-label={`Remover tag ${tag.name}`} onClick={() => onDetach(tag.id)}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}

      <Popover>
        <PopoverTrigger aria-label="Adicionar tag" className="rounded-sm border border-dashed border-linha-forte px-2 py-0.5 text-xs text-texto-suave hover:bg-superficie-2">
          + Tag
        </PopoverTrigger>
        <PopoverContent align="start" className="w-56">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ou criar tag..."
            className="mb-2 w-full rounded-md border border-linha px-2 py-1 text-sm"
          />
          {createError && <p className="mb-2 text-xs text-alerta">{createError}</p>}
          <ul role="listbox" className="max-h-48 space-y-1 overflow-y-auto">
            {matches.map((tag) => (
              <li key={tag.id}>
                <button
                  type="button" role="option" aria-selected="false"
                  onClick={() => onAttach(tag.id)}
                  className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm hover:bg-superficie-2"
                >
                  <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: tag.color }} />
                  {tag.name}
                </button>
              </li>
            ))}
            {query.trim() && !exactMatch && (
              <li>
                <button
                  type="button" role="option" aria-selected="false"
                  onClick={handleCreate}
                  className="w-full rounded px-2 py-1 text-left text-sm text-destaque hover:bg-superficie-2"
                >
                  Criar tag &quot;{query.trim()}&quot;
                </button>
              </li>
            )}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  )
}
