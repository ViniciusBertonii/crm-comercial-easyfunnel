'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  createPipeline, deletePipeline, createStage, updateStage, deleteStage,
} from '@/server/pipelines.actions'
import { createLossReason, deleteLossReason } from '@/server/loss-reasons.actions'

type Stage = {
  id: string
  name: string
  position: number
  stage_type: 'open' | 'won' | 'lost'
  probability?: number | null
}
type Pipeline = { id: string; name: string; pipeline_stages: Stage[] }
type LossReason = { id: string; label: string }

const STAGE_TYPE_LABELS: Record<Stage['stage_type'], string> = { open: 'Aberta', won: 'Ganho', lost: 'Perdido' }

const DEFAULT_PROBABILITY: Record<Stage['stage_type'], number> = { open: 20, won: 100, lost: 0 }

export function SettingsPipelinesClient({
  organizationId, pipelines, lossReasons,
}: {
  organizationId: string
  pipelines: Pipeline[]
  lossReasons: LossReason[]
}) {
  const router = useRouter()
  const [actionError, setActionError] = useState('')
  const [showNewPipelineForm, setShowNewPipelineForm] = useState(false)
  const [newPipelineName, setNewPipelineName] = useState('')
  const [newStageNames, setNewStageNames] = useState(['Novo Lead', 'Fechado ganho', 'Fechado perdido'])
  const [newStageProbabilities, setNewStageProbabilities] = useState(['20', '100', '0'])
  const [newLossReasonLabel, setNewLossReasonLabel] = useState('')

  function stageTypeForIndex(index: number, total: number): Stage['stage_type'] {
    if (index === total - 2) return 'won'
    if (index === total - 1) return 'lost'
    return 'open'
  }

  async function handleCreatePipeline(event: React.FormEvent) {
    event.preventDefault()
    const stages = newStageNames.map((name, index) => {
      const stage_type = stageTypeForIndex(index, newStageNames.length)
      const raw = (newStageProbabilities[index] ?? '').trim()
      const probability = raw === '' ? null : Number(raw)
      return { name, stage_type, probability }
    })
    const result = await createPipeline(organizationId, newPipelineName, stages)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    setShowNewPipelineForm(false)
    setNewPipelineName('')
    router.refresh()
  }

  async function handleDeletePipeline(pipelineId: string) {
    if (!window.confirm('Excluir este pipeline? Esta ação não pode ser desfeita.')) return
    const result = await deletePipeline(pipelineId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleAddStage(pipeline: Pipeline) {
    const name = window.prompt('Nome da nova etapa')
    if (!name) return

    // A nova etapa aberta entra logo após a última etapa aberta, antes das etapas de fechamento
    // (won/lost) — nunca no final, senão ela sempre renderizaria à direita de "Fechado perdido"
    // no kanban. Etapas abertas ocupam as posições 0..N-1 e won/lost as duas últimas (padrão desta
    // fase), então a posição da nova etapa é a quantidade de etapas abertas hoje, e as etapas de
    // fechamento precisam ser empurradas uma posição pra frente pra abrir espaço.
    const terminalStages = pipeline.pipeline_stages.filter((s) => s.stage_type !== 'open')
    const newPosition = pipeline.pipeline_stages.length - terminalStages.length

    const shiftResults = await Promise.all(
      terminalStages.map((stage) => updateStage(stage.id, { position: stage.position + 1 }))
    )
    const shiftFailure = shiftResults.find((r) => !r.ok)
    if (shiftFailure && !shiftFailure.ok) { setActionError(shiftFailure.message); return }

    const result = await createStage(pipeline.id, name, newPosition)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleDeleteStage(stageId: string) {
    if (!window.confirm('Excluir esta etapa?')) return
    const result = await deleteStage(stageId)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleStageProbability(stage: Stage, raw: string) {
    const trimmed = raw.trim()
    const next = trimmed === '' ? null : Number(trimmed)
    const current = stage.probability ?? null
    if (next === current) return
    if (next !== null && (Number.isNaN(next) || next < 0 || next > 100)) {
      setActionError('A probabilidade precisa estar entre 0 e 100.')
      return
    }
    const result = await updateStage(stage.id, { probability: next })
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  async function handleCreateLossReason(event: React.FormEvent) {
    event.preventDefault()
    if (!newLossReasonLabel.trim()) return
    const result = await createLossReason(organizationId, newLossReasonLabel.trim())
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    setNewLossReasonLabel('')
    router.refresh()
  }

  async function handleDeleteLossReason(id: string) {
    if (!window.confirm('Excluir este motivo de perda?')) return
    const result = await deleteLossReason(id)
    if (!result.ok) { setActionError(result.message); return }
    setActionError('')
    router.refresh()
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h1 className="text-lg font-semibold text-texto-forte">Pipelines</h1>
          <button type="button" onClick={() => setShowNewPipelineForm((v) => !v)} className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
            Novo pipeline
          </button>
        </div>

        {actionError && <p className="mb-3 text-xs text-alerta">{actionError}</p>}

        {showNewPipelineForm && (
          <form onSubmit={handleCreatePipeline} className="mb-4 space-y-2 rounded-lg border border-linha p-3">
            <div>
              <label htmlFor="new-pipeline-name" className="mb-1 block text-xs text-texto-suave">Nome do pipeline</label>
              <input id="new-pipeline-name" required value={newPipelineName} onChange={(e) => setNewPipelineName(e.target.value)} className="w-full rounded-md border border-linha px-3 py-1.5 text-sm" />
            </div>
            <div>
              <span className="mb-1 block text-xs text-texto-suave">Etapas (a penúltima é a de ganho, a última é a de perda)</span>
              {newStageNames.map((name, index) => (
                <div key={index} className="mb-1 flex items-center gap-2">
                  <input
                    value={name}
                    onChange={(e) => setNewStageNames((prev) => prev.map((n, i) => (i === index ? e.target.value : n)))}
                    className="flex-1 rounded-md border border-linha px-2 py-1 text-sm"
                  />
                  <label className="flex items-center gap-1 text-xs text-texto-suave">
                    Prob. (%)
                    <input
                      type="number"
                      min={0}
                      max={100}
                      aria-label={`Prob. (%) — ${name || `etapa ${index + 1}`}`}
                      value={newStageProbabilities[index] ?? ''}
                      onChange={(e) => setNewStageProbabilities((prev) => prev.map((p, i) => (i === index ? e.target.value : p)))}
                      className="w-16 rounded-md border border-linha px-2 py-1 text-sm"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setNewStageNames((prev) => prev.filter((_, i) => i !== index))
                      setNewStageProbabilities((prev) => prev.filter((_, i) => i !== index))
                    }}
                    className="text-xs text-texto-suave hover:text-alerta"
                  >
                    Remover
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  setNewStageNames((prev) => [...prev.slice(0, -2), 'Nova etapa', ...prev.slice(-2)])
                  setNewStageProbabilities((prev) => [
                    ...prev.slice(0, -2),
                    String(DEFAULT_PROBABILITY.open),
                    ...prev.slice(-2),
                  ])
                }}
                className="text-xs font-medium text-destaque hover:text-destaque/80"
              >
                + Adicionar etapa aberta
              </button>
            </div>
            <button type="submit" className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
              Criar pipeline
            </button>
          </form>
        )}

        <div className="space-y-4">
          {pipelines.map((pipeline) => (
            <div key={pipeline.id} className="rounded-lg border border-linha p-4">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-texto-forte">{pipeline.name}</h2>
                <button type="button" onClick={() => handleDeletePipeline(pipeline.id)} className="text-xs text-alerta hover:underline">
                  Excluir pipeline
                </button>
              </div>
              <ul className="divide-y divide-linha">
                {[...pipeline.pipeline_stages].sort((a, b) => a.position - b.position).map((stage) => (
                  <li key={stage.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                    <span>{stage.name} <span className="text-xs text-texto-suave">({STAGE_TYPE_LABELS[stage.stage_type]})</span></span>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1 text-xs text-texto-suave">
                        Prob. (%)
                        <input
                          key={`prob-${stage.id}-${stage.probability ?? ''}`}
                          type="number"
                          min={0}
                          max={100}
                          aria-label={`Prob. (%) — ${stage.name}`}
                          defaultValue={stage.probability ?? ''}
                          placeholder={String(DEFAULT_PROBABILITY[stage.stage_type])}
                          onBlur={(e) => handleStageProbability(stage, e.target.value)}
                          className="w-16 rounded-md border border-linha px-2 py-1 text-sm"
                        />
                      </label>
                      {stage.stage_type === 'open' && (
                        <button type="button" onClick={() => handleDeleteStage(stage.id)} className="text-xs text-texto-suave hover:text-alerta">
                          Excluir
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => handleAddStage(pipeline)}
                className="mt-2 text-xs font-medium text-destaque hover:text-destaque/80"
              >
                + Adicionar etapa
              </button>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-texto">Motivos de perda</h2>
        <ul className="mb-3 divide-y divide-linha rounded-lg border border-linha">
          {lossReasons.map((reason) => (
            <li key={reason.id} className="flex items-center justify-between px-3 py-2 text-sm">
              {reason.label}
              <button type="button" onClick={() => handleDeleteLossReason(reason.id)} className="text-xs text-texto-suave hover:text-alerta">
                Excluir
              </button>
            </li>
          ))}
          {lossReasons.length === 0 && <li className="px-3 py-2 text-sm text-texto-suave">Nenhum motivo cadastrado.</li>}
        </ul>
        <form onSubmit={handleCreateLossReason} className="flex items-center gap-2">
          <input
            value={newLossReasonLabel}
            onChange={(e) => setNewLossReasonLabel(e.target.value)}
            placeholder="Novo motivo de perda"
            className="flex-1 rounded-md border border-linha px-3 py-1.5 text-sm"
          />
          <button type="submit" className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
            Adicionar
          </button>
        </form>
      </section>
    </div>
  )
}
