'use client'

import { useState } from 'react'
import Link from 'next/link'
// Import do pacote unificado `radix-ui` (o que o projeto tem declarado em package.json — ver
// src/components/ui/dialog.tsx), não `@radix-ui/react-dialog` direto: aquele pacote só existe
// aqui como dependência transitiva de `radix-ui`, então importá-lo direto funcionaria por
// acidente de resolução de módulos, não por garantia do lockfile. `Dialog.Root/Portal/Overlay/
// Content` tem a mesma API dos dois lados.
import { Dialog } from 'radix-ui'
import { ExternalLink, X } from 'lucide-react'
import { StageRuler, type RulerStage } from './stage-ruler'
import { DealDrawerData } from './deal-drawer-data'
import { DealDrawerConversation } from './deal-drawer-conversation'
import { formatDays } from '@/lib/format'
import { daysSince } from '@/lib/pipeline/board'
import type { DealDetail } from '@/server/deal-detail'
import type { DealConversation } from '@/server/deal-conversations'

type MoveResult = { ok: true; data: unknown } | { ok: false; message: string }

const LABEL = 'font-mono text-[10px] uppercase tracking-[0.12em] text-texto-apagado'
const NUMBER = 'font-mono tabular-nums'

/**
 * Painel lateral do negócio (spec C.4, "Abertura A"): desliza da direita, cobre ~2/3 da
 * largura, o quadro continua visível atrás. Estado mora na URL (`?negocio=<id>`) — quem
 * monta/desmonta este componente é `PipelineBoardClient`, não ele mesmo.
 *
 * A régua de etapas aqui dentro é o caminho acessível por teclado para mover um negócio de
 * etapa — no quadro, o arrasto é gesto de ponteiro (ver comentário em `board.tsx`).
 */
export function DealDrawer({
  detail, stages, lossReasons, now, onClose, onMoveDeal, conversations = [],
}: {
  detail: DealDetail
  stages: RulerStage[]
  lossReasons: { id: string; label: string }[]
  now: Date
  onClose: () => void
  onMoveDeal: (dealId: string, stageId: string, lossReasonId?: string) => Promise<MoveResult>
  // Opcional (padrão []) para não quebrar quem já montava `DealDrawer` antes desta task
  // (tests/pipeline-deal-drawer.test.tsx não passa esta prop).
  conversations?: DealConversation[]
}) {
  const [error, setError] = useState('')
  const [moving, setMoving] = useState(false)
  const [pendingLossStageId, setPendingLossStageId] = useState<string | null>(null)
  const [selectedReasonId, setSelectedReasonId] = useState('')

  const { deal } = detail
  const clientName = deal.company?.name ?? deal.contact?.name ?? ''
  const wonStage = stages.find((s) => s.stageType === 'won') ?? null
  const lostStage = stages.find((s) => s.stageType === 'lost') ?? null

  async function move(stageId: string, lossReasonId?: string) {
    setMoving(true)
    setError('')
    const result = await onMoveDeal(deal.id, stageId, lossReasonId)
    setMoving(false)
    if (!result.ok) setError(result.message)
  }

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose() }}>
      <Dialog.Portal>
        {/* O quadro continua visível atrás: véu leve, sem desfoque. */}
        <Dialog.Overlay className="fixed inset-0 z-40 bg-navegacao/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[66vw] flex-col border-l border-linha-forte bg-fundo shadow-2xl focus:outline-none"
        >
          <header className="flex items-start justify-between gap-4 border-b border-linha px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[19px] font-extrabold leading-tight text-texto-forte">
                {clientName}
              </Dialog.Title>
              <p className="truncate text-[13px] text-texto-suave">{deal.title}</p>
              <p className={`${NUMBER} text-[11px] text-texto-apagado`}>
                {formatDays(daysSince(deal.created_at, now))} de negócio
              </p>
            </div>

            <div className="flex flex-shrink-0 items-center gap-2">
              {wonStage ? (
                <button
                  type="button" disabled={moving} onClick={() => void move(wonStage.id)}
                  className="rounded-sm border border-linha-forte px-2.5 py-1 text-[12px] text-texto hover:border-destaque disabled:opacity-50"
                >
                  Ganho
                </button>
              ) : null}
              {lostStage ? (
                <button
                  type="button" disabled={moving}
                  onClick={() => { setPendingLossStageId(lostStage.id); setSelectedReasonId('') }}
                  className="rounded-sm border border-linha-forte px-2.5 py-1 text-[12px] text-texto hover:border-alerta disabled:opacity-50"
                >
                  Perdido
                </button>
              ) : null}
              <Link
                href={`/deals/${deal.id}`}
                className="flex items-center gap-1 rounded-sm border border-linha px-2.5 py-1 text-[12px] text-texto-suave hover:text-texto"
              >
                Abrir página
                <ExternalLink aria-hidden="true" strokeWidth={1.7} className="h-3 w-3" />
              </Link>
              <Dialog.Close
                aria-label="Fechar"
                className="rounded-sm p-1 text-texto-suave hover:text-texto-forte"
              >
                <X aria-hidden="true" strokeWidth={1.7} className="h-4 w-4" />
              </Dialog.Close>
            </div>
          </header>

          {/*
            Nota de implementação (desvio do brief): a versão original desta casca também
            mostrava aqui um resumo de Probabilidade/Fechamento ao lado da régua — mas
            `DealDrawerData` (Step 6) já traz os dois dentro da seção "Resumo", e ter os
            dois lugares gerava texto duplicado na tela (e quebrava o teste, que busca
            `screen.getByText('10/10/2026')` esperando um único nó). Removido daqui para não
            duplicar a mesma informação; a coluna de dados é a fonte única desses dois campos.
          */}
          <div className="flex items-center gap-6 border-b border-linha px-5 py-3">
            <div className="min-w-0 flex-1">
              <StageRuler
                stages={stages}
                currentStageId={deal.stage_id}
                onSelect={(stageId) => void move(stageId)}
                disabled={moving}
              />
            </div>
          </div>

          {error ? <p role="alert" className="border-b border-linha px-5 py-2 text-[12px] text-alerta">{error}</p> : null}

          {pendingLossStageId ? (
            <div className="flex items-end gap-2 border-b border-linha px-5 py-3">
              <label className="flex flex-col gap-1">
                <span className={LABEL}>Motivo da perda</span>
                <select
                  aria-label="Motivo da perda"
                  value={selectedReasonId}
                  onChange={(e) => setSelectedReasonId(e.target.value)}
                  className="rounded-sm border border-linha bg-superficie px-2 py-1 text-[12px] text-texto"
                >
                  <option value="">Selecione...</option>
                  {lossReasons.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </label>
              <button
                type="button"
                disabled={!selectedReasonId || moving}
                onClick={() => {
                  const stageId = pendingLossStageId
                  setPendingLossStageId(null)
                  void move(stageId, selectedReasonId)
                }}
                className="rounded-sm bg-destaque px-2.5 py-1 text-[12px] font-medium text-sobre-destaque disabled:opacity-50"
              >
                Confirmar perda
              </button>
              <button
                type="button"
                onClick={() => setPendingLossStageId(null)}
                className="rounded-sm px-2.5 py-1 text-[12px] text-texto-suave hover:text-texto"
              >
                Cancelar
              </button>
            </div>
          ) : null}

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-h-0 overflow-y-auto border-r border-linha px-5 py-4">
              <DealDrawerData detail={detail} />
            </div>
            <div className="min-h-0 overflow-y-auto px-5 py-4" data-coluna="conversa">
              <DealDrawerConversation
                organizationId={detail.organizationId}
                contact={deal.contact}
                conversations={conversations}
                timelineMessages={detail.timelineMessages}
              />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
