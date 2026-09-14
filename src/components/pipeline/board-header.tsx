'use client'

import { Star } from 'lucide-react'
import { formatCompactBRL, formatPercent } from '@/lib/format'
import type { BoardIndicators } from '@/lib/pipeline/indicators'

/** Rótulo de seção (A.2.5): mono, caixa-alta, espaçado, `texto-apagado`. */
const LABEL = 'font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado'
/** Todo número da interface (A.2.4). */
const NUMBER = 'font-mono tabular-nums'

function Indicator({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 border-l border-linha px-4 first:border-l-0 first:pl-0">
      <span className={LABEL}>{label}</span>
      <span className={`${NUMBER} text-[19px] font-extrabold leading-none text-texto-forte`}>{value}</span>
      {hint ? <span className={`${NUMBER} text-[11px] text-texto-suave`}>{hint}</span> : null}
    </div>
  )
}

export function BoardHeader({
  pipelines, selectedPipelineId, isFavorite, indicators, onSelectPipeline, onToggleFavorite,
}: {
  pipelines: { id: string; name: string }[]
  selectedPipelineId: string | null
  isFavorite: boolean
  indicators: BoardIndicators
  onSelectPipeline: (pipelineId: string) => void
  onToggleFavorite: () => void
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-linha pb-4">
      <div className="flex flex-wrap items-end gap-0">
        <Indicator label="Em aberto" value={formatCompactBRL(indicators.openValue)} />
        <Indicator label="Previsão" value={formatCompactBRL(indicators.forecastWeighted)} hint="ponderada" />
        <Indicator label="Conversão geral" value={formatPercent(indicators.overallConversionPct)} hint="90 dias" />
        <Indicator
          label="Travados"
          value={formatCompactBRL(indicators.stalledValue)}
          hint={`${indicators.stalledCount} ${indicators.stalledCount === 1 ? 'negócio' : 'negócios'}`}
        />
      </div>

      <div className="flex items-center gap-2">
        <select
          aria-label="Selecionar pipeline"
          value={selectedPipelineId ?? ''}
          onChange={(e) => onSelectPipeline(e.target.value)}
          className="rounded-sm border border-linha bg-superficie px-3 py-1.5 text-sm text-texto"
        >
          {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button
          type="button"
          aria-label={isFavorite ? 'Remover como pipeline padrão' : 'Definir como pipeline padrão'}
          aria-pressed={isFavorite}
          onClick={onToggleFavorite}
          className={isFavorite ? 'text-destaque' : 'text-texto-apagado hover:text-texto-suave'}
        >
          <Star aria-hidden="true" strokeWidth={1.7} className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
