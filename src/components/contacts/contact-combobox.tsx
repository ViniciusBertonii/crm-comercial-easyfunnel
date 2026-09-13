'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

type Contact = { id: string; name: string }

/** Combobox de contato para o formulário de negócio — mesmo padrão do `<CompanyCombobox>`. */
export function ContactCombobox({
  availableContacts, selectedContactId, onSelect, onCreateContact,
}: {
  availableContacts: Contact[]
  selectedContactId: string | null
  onSelect: (contactId: string | null) => void
  onCreateContact: (name: string) => Promise<Contact>
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [locallyCreated, setLocallyCreated] = useState<Contact[]>([])

  const allContacts = [
    ...availableContacts,
    ...locallyCreated.filter((c) => !availableContacts.some((a) => a.id === c.id)),
  ]
  const selected = allContacts.find((c) => c.id === selectedContactId) ?? null
  const matches = allContacts.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
  const exactMatch = allContacts.some((c) => c.name.toLowerCase() === query.trim().toLowerCase())

  function handleSelect(contactId: string) {
    onSelect(contactId)
    setQuery('')
    setOpen(false)
  }

  async function handleCreate() {
    const name = query.trim()
    if (!name) return
    setCreateError(null)
    try {
      const contact = await onCreateContact(name)
      setLocallyCreated((prev) => [...prev, contact])
      onSelect(contact.id)
      setQuery('')
      setOpen(false)
    } catch {
      setCreateError('Não foi possível criar o contato.')
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label="Selecionar contato"
          className="flex-1 rounded-md border border-linha px-3 py-1.5 text-left text-sm text-texto hover:bg-superficie-2"
        >
          {selected ? selected.name : 'Selecionar contato'}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ou criar contato..."
            className="mb-2 w-full rounded-md border border-linha px-2 py-1 text-sm"
          />
          {createError && <p className="mb-2 text-xs text-alerta">{createError}</p>}
          <ul role="listbox" className="max-h-48 space-y-1 overflow-y-auto">
            {matches.map((contact) => (
              <li key={contact.id}>
                <button
                  type="button" role="option" aria-selected={contact.id === selectedContactId}
                  onClick={() => handleSelect(contact.id)}
                  className="w-full rounded px-2 py-1 text-left text-sm hover:bg-superficie-2"
                >
                  {contact.name}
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
                  Criar contato &quot;{query.trim()}&quot;
                </button>
              </li>
            )}
          </ul>
        </PopoverContent>
      </Popover>

      {selected && (
        <button type="button" aria-label="Remover contato" onClick={() => onSelect(null)} className="text-texto-suave hover:text-alerta">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
