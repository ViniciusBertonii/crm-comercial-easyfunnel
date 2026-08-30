'use client'

import type { FilterState, FilterCondition } from '@/lib/filter-state'

export type FilterableField = {
  key: string
  label: string
  type: 'text' | 'number' | 'select' | 'date'
  options?: { value: string; label: string }[]
}

const OPERATORS_BY_TYPE: Record<FilterableField['type'], { value: string; label: string }[]> = {
  text: [{ value: 'eq', label: 'é' }, { value: 'contains', label: 'contém' }],
  select: [{ value: 'eq', label: 'é' }, { value: 'neq', label: 'não é' }],
  number: [{ value: 'eq', label: '=' }, { value: 'gt', label: '>' }, { value: 'lt', label: '<' }],
  date: [{ value: 'after', label: 'depois de' }, { value: 'before', label: 'antes de' }],
}

export function FilterBuilder({
  fields, value, onChange,
}: {
  fields: FilterableField[]
  value: FilterState
  onChange: (state: FilterState) => void
}) {
  function updateCondition(index: number, patch: Partial<FilterCondition>) {
    const conditions = value.conditions.map((c, i) => (i === index ? { ...c, ...patch } : c))
    onChange({ ...value, conditions })
  }

  function addCondition() {
    const firstField = fields[0]
    onChange({
      ...value,
      conditions: [...value.conditions, { field: firstField.key, operator: OPERATORS_BY_TYPE[firstField.type][0].value, value: '' }],
    })
  }

  function removeCondition(index: number) {
    onChange({ ...value, conditions: value.conditions.filter((_, i) => i !== index) })
  }

  return (
    <div className="space-y-2 rounded-lg border border-gray-200 p-3">
      <label className="flex items-center gap-2 text-xs text-gray-500">
        Combinar condições com
        <select
          aria-label="Combinar condições"
          value={value.combinator}
          onChange={(e) => onChange({ ...value, combinator: e.target.value as 'and' | 'or' })}
          className="rounded border border-gray-200 text-xs"
        >
          <option value="and">E (todas)</option>
          <option value="or">OU (qualquer uma)</option>
        </select>
      </label>

      {value.conditions.map((condition, index) => {
        const field = fields.find((f) => f.key === condition.field) ?? fields[0]
        return (
          <div key={index} className="flex items-center gap-2">
            <select
              aria-label="Campo"
              value={condition.field}
              onChange={(e) => {
                const nextField = fields.find((f) => f.key === e.target.value)!
                updateCondition(index, { field: nextField.key, operator: OPERATORS_BY_TYPE[nextField.type][0].value })
              }}
              className="rounded border border-gray-200 px-2 py-1 text-sm"
            >
              {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>

            <select
              aria-label="Operador"
              value={condition.operator}
              onChange={(e) => updateCondition(index, { operator: e.target.value })}
              className="rounded border border-gray-200 px-2 py-1 text-sm"
            >
              {OPERATORS_BY_TYPE[field.type].map((op) => <option key={op.value} value={op.value}>{op.label}</option>)}
            </select>

            {field.type === 'select' ? (
              <select
                aria-label="Valor"
                value={condition.value as string}
                onChange={(e) => updateCondition(index, { value: e.target.value })}
                className="rounded border border-gray-200 px-2 py-1 text-sm"
              >
                <option value="">Selecione...</option>
                {field.options?.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            ) : (
              <input
                aria-label="Valor"
                type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                value={condition.value as string}
                onChange={(e) => updateCondition(index, { value: e.target.value })}
                className="rounded border border-gray-200 px-2 py-1 text-sm"
              />
            )}

            <button type="button" aria-label="Remover condição" onClick={() => removeCondition(index)} className="text-xs text-gray-400 hover:text-danger-600">
              Remover
            </button>
          </div>
        )
      })}

      <button type="button" onClick={addCondition} className="text-xs font-medium text-accent hover:text-accent-hover">
        + Adicionar condição
      </button>
    </div>
  )
}
