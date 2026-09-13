'use client'

import Link from 'next/link'
import { formatBRL, formatPercent } from '@/lib/format'
import type { DealDetail } from '@/server/deal-detail'

const LABEL = 'font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado'
const NUMBER = 'font-mono tabular-nums'

/** `2026-10-10` → `10/10/2026`. Coluna DATE: fatiada, nunca passada por `new Date` (fuso). */
function formatDateColumn(date: string | null): string {
  if (!date) return '—'
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-linha py-1.5 last:border-b-0">
      <span className="text-[12px] text-texto-suave">{label}</span>
      <span className={`${NUMBER} text-[12px] text-texto`}>{value}</span>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className={LABEL}>{title}</h3>
      <div>{children}</div>
    </section>
  )
}

// Campos personalizados: `DealDetail` (Task 8) tipa `customFieldDefinitions`/`customFieldValues`
// como `unknown[]` — o contrato real vem das tabelas `custom_field_definitions`
// (name, field_type, options) e `custom_field_values` (definition_id, value jsonb), e dos 12
// tipos que `CustomFieldDefinitionLike` (src/components/custom-fields/custom-field-input.tsx)
// já enumera. Tipado aqui, não em `deal-detail.ts`, para não expandir o contrato de uma task
// alheia; se um dia esse tipo virar concreto lá, este cast some sozinho.
type CustomFieldOption = { value: string; label: string }
type CustomFieldType =
  | 'text' | 'textarea' | 'number' | 'currency' | 'date' | 'datetime'
  | 'checkbox' | 'select' | 'multiselect' | 'phone' | 'email' | 'url'
type CustomFieldDefinitionRow = {
  id: string
  name: string
  field_type: CustomFieldType
  options: CustomFieldOption[] | null
}
type CustomFieldValueRow = { definition_id: string; value: unknown }

// Tipos cujo valor é numérico e por isso vai em `font-mono tabular-nums`; os demais (texto,
// seleção, sim/não, link) ficam na fonte normal — monoespaçar rótulo de opção ou "Sim"/"Não"
// não é número, é só texto que por acaso não tem letra descendente.
const NUMERIC_FIELD_TYPES = new Set<CustomFieldType>(['currency', 'number', 'date', 'datetime'])

/**
 * Formata o valor de um campo personalizado para leitura, por tipo. `null` quando o campo não
 * tem valor utilizável — o chamador não renderiza a linha nesse caso (campo sem valor não
 * aparece, spec do painel).
 */
function renderCustomFieldValue(definition: CustomFieldDefinitionRow, raw: unknown): React.ReactNode | null {
  switch (definition.field_type) {
    case 'currency':
      return typeof raw === 'number' ? formatBRL(raw) : null

    case 'number':
      return typeof raw === 'number' ? String(raw) : null

    case 'date':
      // Coluna DATE (`YYYY-MM-DD`): fatiada, nunca `new Date` — o fuso trocaria o dia.
      return typeof raw === 'string' && raw ? formatDateColumn(raw) : null

    case 'datetime': {
      // `timestamptz` de verdade (não uma coluna DATE): `new Date` é legítimo aqui.
      if (typeof raw !== 'string' || !raw) return null
      const parsed = new Date(raw)
      if (Number.isNaN(parsed.getTime())) return null
      const datePart = parsed.toLocaleDateString('pt-BR')
      const timePart = parsed.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      return `${datePart} ${timePart}`
    }

    case 'checkbox':
      return typeof raw === 'boolean' ? (raw ? 'Sim' : 'Não') : null

    case 'select': {
      if (typeof raw !== 'string' || !raw) return null
      // Fallback pro valor cru: a definição pode ter sido editada depois de o valor ser
      // gravado, e a opção que o gerou pode não existir mais na lista atual.
      return definition.options?.find((opt) => opt.value === raw)?.label ?? raw
    }

    case 'multiselect': {
      if (!Array.isArray(raw) || raw.length === 0) return null
      const labels = raw.map((value) => definition.options?.find((opt) => opt.value === value)?.label ?? String(value))
      return labels.join(', ')
    }

    case 'url':
    case 'email': {
      if (typeof raw !== 'string' || !raw) return null
      const href = definition.field_type === 'email' ? `mailto:${raw}` : raw
      return (
        <a href={href} className="text-destaque hover:underline">
          {raw}
        </a>
      )
    }

    case 'phone':
      return typeof raw === 'string' && raw ? raw : null

    case 'textarea':
      return typeof raw === 'string' && raw ? <span className="whitespace-pre-line">{raw}</span> : null

    default: // text
      return typeof raw === 'string' && raw ? raw : null
  }
}

function CustomFieldsSection({
  definitions, values,
}: {
  definitions: CustomFieldDefinitionRow[]
  values: CustomFieldValueRow[]
}) {
  if (definitions.length === 0) return null

  const rawByDefinition = new Map(values.map((v) => [v.definition_id, v.value]))
  const rows: { definition: CustomFieldDefinitionRow; node: React.ReactNode }[] = []
  for (const definition of definitions) {
    const raw = rawByDefinition.get(definition.id)
    const node = raw === undefined ? null : renderCustomFieldValue(definition, raw)
    if (node !== null) rows.push({ definition, node })
  }

  // Campo sem valor preenchido não aparece; se nenhum campo tiver valor, a seção some inteira.
  if (rows.length === 0) return null

  return (
    <Section title="Campos personalizados">
      {rows.map(({ definition, node }) => (
        <div key={definition.id} className="flex items-center justify-between gap-3 border-b border-linha py-1.5 last:border-b-0">
          <span className="text-[12px] text-texto-suave">{definition.name}</span>
          <span className={`text-[12px] text-texto ${NUMERIC_FIELD_TYPES.has(definition.field_type) ? NUMBER : ''}`}>
            {node}
          </span>
        </div>
      ))}
    </Section>
  )
}

/**
 * Coluna esquerda do painel, em leitura: os dados estruturados do negócio.
 *
 * `now` faz parte da assinatura (pedida pela task) para manter simetria com o resto do
 * painel, que usa `now` para idade/prazos relativos a hoje — nenhuma seção desta coluna
 * precisa disso hoje, então fica só como propriedade de `props`, sem virar variável: uma
 * variável desestruturada e nunca lida acende aviso de lint (`no-unused-vars`), e não
 * inventa uso frágil só para calar o linter.
 */
export function DealDrawerData(props: { detail: DealDetail; now: Date }) {
  const { detail } = props
  const { deal } = detail
  const ownerName = detail.owners.find((o) => o.id === deal.owner_id)?.name ?? '—'
  const customFieldDefinitions = detail.customFieldDefinitions as unknown as CustomFieldDefinitionRow[]
  const customFieldValues = detail.customFieldValues as unknown as CustomFieldValueRow[]

  return (
    <div className="flex flex-col gap-5">
      <Section title="Resumo">
        <Row label="Valor" value={formatBRL(deal.value)} />
        <Row label="Responsável" value={<span className="font-sans normal-case tracking-normal">{ownerName}</span>} />
        <Row label="Fechamento previsto" value={formatDateColumn(deal.expected_close_date)} />
        <Row label="Probabilidade" value={formatPercent(deal.probability)} />
        <Row
          label="Origem"
          value={<span className="font-sans normal-case tracking-normal">{deal.source ?? '—'}</span>}
        />
      </Section>

      <Section title="Cliente">
        {deal.company ? (
          <div className="flex items-center justify-between gap-3 border-b border-linha py-1.5 last:border-b-0">
            <span className="text-[12px] text-texto-suave">Empresa</span>
            <Link href={`/companies/${deal.company.id}`} className="text-[12px] text-destaque hover:underline">
              {deal.company.name}
            </Link>
          </div>
        ) : null}
        {deal.contact ? (
          <div className="flex items-center justify-between gap-3 border-b border-linha py-1.5 last:border-b-0">
            <span className="text-[12px] text-texto-suave">Contato</span>
            <Link href={`/contacts/${deal.contact.id}`} className="text-[12px] text-destaque hover:underline">
              {deal.contact.name}
            </Link>
          </div>
        ) : null}
        {!deal.company && !deal.contact ? <p className="text-[12px] text-texto-apagado">Sem cliente vinculado.</p> : null}
      </Section>

      <Section title="Tags">
        {deal.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {deal.tags.map((tag) => (
              <span
                key={tag.id}
                className="px-1.5 py-0.5 text-[11px] font-medium text-sobre-etiqueta"
                style={{ backgroundColor: tag.color, borderRadius: 2 }}
              >
                {tag.name}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-texto-apagado">Sem tags.</p>
        )}
      </Section>

      <Section title="Tarefas abertas">
        <div className="flex flex-col">
          {detail.openTasks.length === 0 ? <p className="text-[12px] text-texto-apagado">Nenhuma tarefa aberta.</p> : null}
          {detail.openTasks.map((task) => (
            <div key={task.id} className="flex items-center justify-between gap-3 border-b border-linha py-1.5 last:border-b-0">
              <span className="text-[12px] text-texto">{task.title}</span>
              <span className={`${NUMBER} text-[11px] text-texto-suave`}>{formatDateColumn(task.due_date)}</span>
            </div>
          ))}
        </div>
        <Link
          href={`/deals/${deal.id}`}
          className="mt-1.5 inline-block text-[12px] text-destaque hover:underline"
        >
          + tarefa
        </Link>
      </Section>

      <CustomFieldsSection definitions={customFieldDefinitions} values={customFieldValues} />
    </div>
  )
}
