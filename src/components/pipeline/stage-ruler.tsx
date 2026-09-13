'use client'

export type RulerStage = { id: string; name: string; position: number; stageType: 'open' | 'won' | 'lost' }

/**
 * Régua de etapas clicável (spec C.4): move o negócio sem arrastar, pela mesma
 * Server Action do arrasto. É também o caminho acessível por teclado para mover
 * um negócio — no quadro, arrastar é gesto de ponteiro.
 */
export function StageRuler({
  stages, currentStageId, onSelect, disabled,
}: {
  stages: RulerStage[]
  currentStageId: string
  onSelect: (stageId: string) => void
  disabled: boolean
}) {
  const open = stages.filter((s) => s.stageType === 'open').sort((a, b) => a.position - b.position)
  const currentIndex = open.findIndex((s) => s.id === currentStageId)

  return (
    <nav aria-label="Etapas do pipeline" className="flex items-stretch gap-px">
      {open.map((stage, index) => {
        const isCurrent = stage.id === currentStageId
        const isPast = currentIndex >= 0 && index < currentIndex
        return (
          <button
            key={stage.id}
            type="button"
            disabled={disabled}
            aria-current={isCurrent ? 'step' : undefined}
            onClick={() => { if (!isCurrent) onSelect(stage.id) }}
            className={`flex-1 border-t-2 px-2 py-1.5 text-left text-[11px] transition-colors disabled:opacity-50 ${
              isCurrent
                ? 'border-destaque text-texto-forte'
                : isPast
                  ? 'border-linha-forte text-texto-suave hover:text-texto'
                  : 'border-linha text-texto-apagado hover:text-texto-suave'
            }`}
          >
            {stage.name}
          </button>
        )
      })}
    </nav>
  )
}
