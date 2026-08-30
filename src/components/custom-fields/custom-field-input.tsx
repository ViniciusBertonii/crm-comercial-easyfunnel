'use client'

export type CustomFieldDefinitionLike = {
  name: string
  field_type: 'text' | 'textarea' | 'number' | 'currency' | 'date' | 'datetime' | 'checkbox' | 'select' | 'multiselect' | 'phone' | 'email' | 'url'
  options: { value: string; label: string }[] | null
  required: boolean
}

const INPUT_CLASS = 'w-full rounded-md border border-gray-200 px-3 py-1.5 text-sm'

export function CustomFieldInput({
  definition, value, onChange,
}: {
  definition: CustomFieldDefinitionLike & { id?: string }
  value: unknown
  onChange: (value: unknown) => void
}) {
  const { field_type, name, options, required } = definition
  // O `id` do DOM vem do UUID da definição, não do nome legível: nomes com espaços/acentos
  // ("Valor do contrato") quebram a associação com o <label htmlFor> e duas definições com o
  // mesmo nome colidiriam. Cai para o nome só nos usos sem definição persistida (testes).
  const inputId = definition.id ?? name

  if (field_type === 'textarea') {
    return (
      <textarea
        id={inputId} aria-label={name} required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  if (field_type === 'number' || field_type === 'currency') {
    return (
      <input
        id={inputId} aria-label={name} type="number" required={required} className={INPUT_CLASS}
        value={value === null || value === undefined ? '' : (value as number)}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      />
    )
  }

  if (field_type === 'date') {
    return (
      <input
        id={inputId} aria-label={name} type="date" required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  if (field_type === 'datetime') {
    return (
      <input
        id={inputId} aria-label={name} type="datetime-local" required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      />
    )
  }

  if (field_type === 'checkbox') {
    return (
      <input
        id={inputId} aria-label={name} type="checkbox" checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
      />
    )
  }

  if (field_type === 'select') {
    return (
      <select
        id={inputId} aria-label={name} required={required} className={INPUT_CLASS}
        value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Selecione...</option>
        {options?.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
      </select>
    )
  }

  if (field_type === 'multiselect') {
    const selected = Array.isArray(value) ? (value as string[]) : []
    return (
      <fieldset className="space-y-1">
        <legend className="sr-only">{name}</legend>
        {options?.map((opt) => (
          <label key={opt.value} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox" aria-label={opt.label}
              checked={selected.includes(opt.value)}
              onChange={() => onChange(
                selected.includes(opt.value) ? selected.filter((v) => v !== opt.value) : [...selected, opt.value]
              )}
            />
            {opt.label}
          </label>
        ))}
      </fieldset>
    )
  }

  // text, phone, email, url
  const htmlType = field_type === 'email' ? 'email' : field_type === 'url' ? 'url' : field_type === 'phone' ? 'tel' : 'text'
  return (
    <input
      id={inputId} aria-label={name} type={htmlType} required={required} className={INPUT_CLASS}
      value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)}
    />
  )
}
