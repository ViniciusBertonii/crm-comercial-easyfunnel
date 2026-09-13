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

/**
 * Tipos cujo valor o usuário digita caractere a caractere. Para esses, o valor fica num rascunho
 * local e só vai para o servidor no blur — gravar a cada tecla dispararia um upsert +
 * `router.refresh()` por caractere e o `values` que volta do refresh sobrescreveria o que ainda
 * está sendo digitado. Os demais tipos (checkbox/select/multiselect) são escolhas discretas: uma
 * interação = um valor final, então gravam na hora.
 */
const TYPED_FIELD_TYPES: FieldType[] = [
  'text', 'textarea', 'number', 'currency', 'date', 'datetime', 'phone', 'email', 'url',
]

/**
 * "Limpo" = sem valor. Inclui a string vazia porque limpar um `select` devolve `''`, que o trigger
 * de validação rejeitaria por não ser uma opção válida — mesma classe de problema do `null` dos
 * campos numéricos. Um array vazio (multiselect) continua sendo um valor válido e é gravado.
 */
function isCleared(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}

export function CustomFieldsPanel({
  definitions, values, onSave, onCreateDefinition, onDelete,
}: {
  definitions: Definition[]
  values: ValueRow[]
  onSave: (definitionId: string, value: unknown) => void
  onCreateDefinition: (input: NewDefinitionInput) => Promise<void> | void
  onDelete?: (definitionId: string) => void
}) {
  const [drafts, setDrafts] = useState<Record<string, unknown>>({})
  const [showForm, setShowForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<FieldType>('text')
  const [newOptions, setNewOptions] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  const needsOptions = newType === 'select' || newType === 'multiselect'

  /** Grava (ou limpa) o valor de um campo, se ele de fato mudou em relação ao que veio do servidor. */
  function commit(definitionId: string, persistedValue: unknown, nextValue: unknown) {
    if (nextValue === persistedValue) return
    if (isCleared(nextValue)) {
      // Nunca houve valor gravado: limpar um campo já vazio não precisa ir ao servidor.
      if (isCleared(persistedValue)) return
      onDelete?.(definitionId)
      return
    }
    onSave(definitionId, nextValue)
  }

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
        <p className="text-sm text-texto-suave">Nenhum campo personalizado configurado.</p>
      ) : (
        definitions.map((definition) => {
          const persistedValue = values.find((v) => v.definition_id === definition.id)?.value ?? null
          const isTyped = TYPED_FIELD_TYPES.includes(definition.field_type)
          const draft = definition.id in drafts ? drafts[definition.id] : persistedValue
          return (
            <div
              key={definition.id}
              onBlur={isTyped ? () => {
                commit(definition.id, persistedValue, draft)
                setDrafts((prev) => {
                  const next = { ...prev }
                  delete next[definition.id]
                  return next
                })
              } : undefined}
            >
              <label htmlFor={definition.id} className="mb-1 block text-xs text-texto-suave">
                {definition.name}{definition.required && ' *'}
              </label>
              <CustomFieldInput
                definition={definition}
                value={isTyped ? draft : persistedValue}
                onChange={(value) => {
                  if (isTyped) {
                    setDrafts((prev) => ({ ...prev, [definition.id]: value }))
                    return
                  }
                  commit(definition.id, persistedValue, value)
                }}
              />
            </div>
          )
        })
      )}

      {showForm ? (
        <form onSubmit={handleCreate} className="space-y-2 rounded-lg border border-linha p-3">
          <div>
            <label htmlFor="new-field-name" className="mb-1 block text-xs text-texto-suave">Nome do campo</label>
            <input
              id="new-field-name" value={newName} onChange={(e) => setNewName(e.target.value)}
              className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-field-type" className="mb-1 block text-xs text-texto-suave">Tipo do campo</label>
            <select
              id="new-field-type" value={newType} onChange={(e) => setNewType(e.target.value as FieldType)}
              className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
            >
              {FIELD_TYPE_LABELS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          {needsOptions && (
            <div>
              <label htmlFor="new-field-options" className="mb-1 block text-xs text-texto-suave">
                Opções (separadas por vírgula)
              </label>
              <input
                id="new-field-options" value={newOptions} onChange={(e) => setNewOptions(e.target.value)}
                className="w-full rounded-md border border-linha px-3 py-1.5 text-sm"
              />
            </div>
          )}
          <div className="flex items-center gap-2">
            <button type="submit" disabled={isCreating} className="rounded-md bg-destaque px-3 py-1 text-sm font-medium text-sobre-destaque hover:bg-destaque/90 disabled:opacity-50">
              {isCreating ? 'Criando...' : 'Criar campo'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-md border border-linha px-3 py-1 text-sm text-texto hover:bg-superficie-2">
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button" onClick={() => setShowForm(true)}
          className="rounded-md border border-dashed border-linha-forte px-3 py-1 text-xs text-texto-suave hover:bg-superficie-2"
        >
          + Adicionar campo
        </button>
      )}
    </div>
  )
}
