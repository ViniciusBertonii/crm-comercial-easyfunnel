'use client'

import { useState } from 'react'
import { CustomFieldInput, type CustomFieldDefinitionLike } from './custom-field-input'

type FieldType = CustomFieldDefinitionLike['field_type']
type Definition = CustomFieldDefinitionLike & { id: string }
type ValueRow = { definition_id: string; value: unknown }

export type NewDefinitionInput = {
  name: string
  field_type: FieldType
  options?: { value: string; label: string }[]
}

const FIELD_TYPE_LABELS: { value: FieldType; label: string }[] = [
  { value: 'text', label: 'Texto' },
  { value: 'textarea', label: 'Texto longo' },
  { value: 'number', label: 'Número' },
  { value: 'currency', label: 'Moeda' },
  { value: 'date', label: 'Data' },
  { value: 'datetime', label: 'Data e hora' },
  { value: 'checkbox', label: 'Sim/Não' },
  { value: 'select', label: 'Seleção única' },
  { value: 'multiselect', label: 'Seleção múltipla' },
  { value: 'phone', label: 'Telefone' },
  { value: 'email', label: 'E-mail' },
  { value: 'url', label: 'URL' },
]

/**
 * Parsing mínimo das opções de um campo select/multiselect: uma lista separada por
 * vírgulas onde cada item vira `{ value, label }` com o mesmo texto (rótulos legíveis são o
 * que o usuário digita; um `value` técnico separado não é necessário nesta fase). Itens
 * vazios e espaços nas pontas são descartados.
 */
export function parseOptionsInput(raw: string): { value: string; label: string }[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => ({ value: part, label: part }))
}

export function CustomFieldsPanel({
  definitions, values, onSave, onCreateDefinition,
}: {
  definitions: Definition[]
  values: ValueRow[]
  onSave: (definitionId: string, value: unknown) => void
  onCreateDefinition: (input: NewDefinitionInput) => Promise<void> | void
}) {
  const [showForm, setShowForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<FieldType>('text')
  const [newOptions, setNewOptions] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  const needsOptions = newType === 'select' || newType === 'multiselect'

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault()
    const name = newName.trim()
    if (!name) return
    const options = needsOptions ? parseOptionsInput(newOptions) : undefined
    setIsCreating(true)
    await onCreateDefinition(options ? { name, field_type: newType, options } : { name, field_type: newType })
    setIsCreating(false)
    setShowForm(false)
    setNewName(''); setNewType('text'); setNewOptions('')
  }

  return (
    <div className="space-y-3">
      {definitions.length === 0 ? (
        <p className="text-sm text-gray-400">Nenhum campo personalizado configurado.</p>
      ) : (
        definitions.map((definition) => {
          const currentValue = values.find((v) => v.definition_id === definition.id)?.value ?? null
          return (
            <div key={definition.id}>
              <label htmlFor={definition.id} className="mb-1 block text-xs text-gray-500">
                {definition.name}{definition.required && ' *'}
              </label>
              <CustomFieldInput
                definition={definition}
                value={currentValue}
                onChange={(value) => onSave(definition.id, value)}
              />
            </div>
          )
        })
      )}

      {showForm ? (
        <form onSubmit={handleCreate} className="space-y-2 rounded-lg border border-gray-200 p-3">
          <div>
            <label htmlFor="new-field-name" className="mb-1 block text-xs text-gray-500">Nome do campo</label>
            <input
              id="new-field-name" value={newName} onChange={(e) => setNewName(e.target.value)}
              className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-field-type" className="mb-1 block text-xs text-gray-500">Tipo do campo</label>
            <select
              id="new-field-type" value={newType} onChange={(e) => setNewType(e.target.value as FieldType)}
              className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
            >
              {FIELD_TYPE_LABELS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          {needsOptions && (
            <div>
              <label htmlFor="new-field-options" className="mb-1 block text-xs text-gray-500">
                Opções (separadas por vírgula)
              </label>
              <input
                id="new-field-options" value={newOptions} onChange={(e) => setNewOptions(e.target.value)}
                className="w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm"
              />
            </div>
          )}
          <div className="flex items-center gap-2">
            <button type="submit" disabled={isCreating} className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50">
              {isCreating ? 'Criando...' : 'Criar campo'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-md border border-gray-200 px-3 py-1 text-sm text-gray-700 hover:bg-gray-50">
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button" onClick={() => setShowForm(true)}
          className="rounded-md border border-dashed border-gray-300 px-3 py-1 text-xs text-gray-500 hover:bg-gray-50"
        >
          + Adicionar campo
        </button>
      )}
    </div>
  )
}
