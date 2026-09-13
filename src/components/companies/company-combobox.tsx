'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

type Company = { id: string; name: string }

/**
 * Combobox de empresa para os formulários de Lead/Contato: filtra as empresas já carregadas
 * da organização pelo nome digitado e, quando não há correspondência exata, oferece criar
 * uma nova sem sair do formulário (mesmo padrão do `<TagPicker>`). Diferente do TagPicker,
 * é seleção única — um lead/contato tem no máximo uma empresa.
 */
export function CompanyCombobox({
  availableCompanies, selectedCompanyId, onSelect, onCreateCompany,
}: {
  availableCompanies: Company[]
  selectedCompanyId: string | null
  onSelect: (companyId: string | null) => void
  onCreateCompany: (name: string) => Promise<Company>
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  // Empresas criadas inline ainda não chegaram na prop (que só se atualiza no próximo
  // `router.refresh()` do servidor), então são mescladas localmente para que a recém-criada
  // já apareça como selecionada no gatilho.
  const [locallyCreated, setLocallyCreated] = useState<Company[]>([])

  const allCompanies = [
    ...availableCompanies,
    ...locallyCreated.filter((c) => !availableCompanies.some((a) => a.id === c.id)),
  ]
  const selected = allCompanies.find((c) => c.id === selectedCompanyId) ?? null
  const matches = allCompanies.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
  const exactMatch = allCompanies.some((c) => c.name.toLowerCase() === query.trim().toLowerCase())

  function handleSelect(companyId: string) {
    onSelect(companyId)
    setQuery('')
    setOpen(false)
  }

  async function handleCreate() {
    const name = query.trim()
    if (!name) return
    setCreateError(null)
    try {
      const company = await onCreateCompany(name)
      setLocallyCreated((prev) => [...prev, company])
      onSelect(company.id)
      setQuery('')
      setOpen(false)
    } catch {
      setCreateError('Não foi possível criar a empresa.')
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label="Selecionar empresa"
          className="flex-1 rounded-md border border-linha px-3 py-1.5 text-left text-sm text-texto hover:bg-superficie-2"
        >
          {selected ? selected.name : 'Selecionar empresa'}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar ou criar empresa..."
            className="mb-2 w-full rounded-md border border-linha px-2 py-1 text-sm"
          />
          {createError && <p className="mb-2 text-xs text-alerta">{createError}</p>}
          <ul role="listbox" className="max-h-48 space-y-1 overflow-y-auto">
            {matches.map((company) => (
              <li key={company.id}>
                <button
                  type="button" role="option" aria-selected={company.id === selectedCompanyId}
                  onClick={() => handleSelect(company.id)}
                  className="w-full rounded px-2 py-1 text-left text-sm hover:bg-superficie-2"
                >
                  {company.name}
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
                  Criar empresa &quot;{query.trim()}&quot;
                </button>
              </li>
            )}
          </ul>
        </PopoverContent>
      </Popover>

      {selected && (
        <button
          type="button" aria-label="Remover empresa"
          onClick={() => onSelect(null)}
          className="text-texto-suave hover:text-alerta"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
