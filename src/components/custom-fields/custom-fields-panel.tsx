'use client'

import { CustomFieldInput, type CustomFieldDefinitionLike } from './custom-field-input'

type Definition = CustomFieldDefinitionLike & { id: string }
type ValueRow = { definition_id: string; value: unknown }

export function CustomFieldsPanel({
  definitions, values, onSave,
}: {
  definitions: Definition[]
  values: ValueRow[]
  onSave: (definitionId: string, value: unknown) => void
}) {
  if (definitions.length === 0) {
    return <p className="text-sm text-gray-400">Nenhum campo personalizado configurado.</p>
  }

  return (
    <div className="space-y-3">
      {definitions.map((definition) => {
        const currentValue = values.find((v) => v.definition_id === definition.id)?.value ?? null
        return (
          <div key={definition.id}>
            <label htmlFor={definition.name} className="mb-1 block text-xs text-gray-500">
              {definition.name}{definition.required && ' *'}
            </label>
            <CustomFieldInput
              definition={definition}
              value={currentValue}
              onChange={(value) => onSave(definition.id, value)}
            />
          </div>
        )
      })}
    </div>
  )
}
