import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StageRuler } from '@/components/pipeline/stage-ruler'

const stages = [
  { id: 's1', name: 'Entrada', position: 1, stageType: 'open' as const },
  { id: 's2', name: 'Proposta', position: 2, stageType: 'open' as const },
  { id: 's3', name: 'Negociação', position: 3, stageType: 'open' as const },
]

describe('StageRuler', () => {
  it('marca a etapa atual e deixa as outras clicáveis', async () => {
    const onSelect = vi.fn()
    render(<StageRuler stages={stages} currentStageId="s2" onSelect={onSelect} disabled={false} />)

    expect(screen.getByRole('button', { name: 'Proposta' })).toHaveAttribute('aria-current', 'step')
    await userEvent.click(screen.getByRole('button', { name: 'Negociação' }))
    expect(onSelect).toHaveBeenCalledWith('s3')
  })

  it('não dispara nada ao clicar na etapa em que o negócio já está', async () => {
    const onSelect = vi.fn()
    render(<StageRuler stages={stages} currentStageId="s2" onSelect={onSelect} disabled={false} />)
    await userEvent.click(screen.getByRole('button', { name: 'Proposta' }))
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('desabilita tudo enquanto um movimento está em andamento', () => {
    render(<StageRuler stages={stages} currentStageId="s2" onSelect={vi.fn()} disabled />)
    for (const stage of stages) {
      expect(screen.getByRole('button', { name: stage.name })).toBeDisabled()
    }
  })

  it('só mostra etapas abertas', () => {
    render(
      <StageRuler
        stages={[...stages, { id: 's4', name: 'Ganho', position: 4, stageType: 'won' as const }]}
        currentStageId="s1" onSelect={vi.fn()} disabled={false}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Ganho' })).not.toBeInTheDocument()
  })
})
