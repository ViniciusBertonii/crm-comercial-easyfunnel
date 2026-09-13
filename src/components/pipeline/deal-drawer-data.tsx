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

/** Coluna esquerda do painel, em leitura: os dados estruturados do negócio. */
export function DealDrawerData({
  detail, now,
}: {
  detail: DealDetail
  now: Date
}) {
  const { deal } = detail
  const ownerName = detail.owners.find((o) => o.id === deal.owner_id)?.name ?? '—'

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

      <Section title="Campos personalizados">
        {/* A Task 8 ainda não define o shape de valor por tipo de campo (texto/número/data/opção);
            renderizar aqui exigiria esse contrato, que fica para quando o editor de campos
            personalizados (fora do escopo desta task) existir. `now` é recebido para manter a
            mesma assinatura que o resto do painel usa para datas relativas, e passa a ser
            consumido quando um campo de data personalizada precisar de formatação relativa a hoje. */}
        {detail.customFieldDefinitions.length === 0 ? (
          <p className="text-[12px] text-texto-apagado">Nenhum campo personalizado configurado.</p>
        ) : (
          <p data-now={now.toISOString()} className="text-[12px] text-texto-apagado">
            {detail.customFieldDefinitions.length} campo(s) configurado(s) — exibição detalhada ainda não implementada.
          </p>
        )}
      </Section>
    </div>
  )
}
