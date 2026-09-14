import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BoardHeader } from '@/components/pipeline/board-header'

const indicators = {
  openValue: 114500, forecastWeighted: 41300, overallConversionPct: 30,
  stalledValue: 18000, stalledCount: 4,
}

function renderHeader(over: Partial<React.ComponentProps<typeof BoardHeader>> = {}) {
  return render(
    <BoardHeader
      pipelines={[{ id: 'p1', name: 'Vendas' }, { id: 'p2', name: 'Parcerias' }]}
      selectedPipelineId="p1"
      isFavorite={false}
      indicators={indicators}
      onSelectPipeline={vi.fn()}
      onToggleFavorite={vi.fn()}
      {...over}
    />,
  )
}

describe('BoardHeader', () => {
  it('mostra os quatro indicadores com rótulo e valor', () => {
    renderHeader()
    expect(screen.getByText('Em aberto')).toBeInTheDocument()
    expect(screen.getByText('R$ 114,5 mil')).toBeInTheDocument()
    expect(screen.getByText('Previsão')).toBeInTheDocument()
    expect(screen.getByText('R$ 41,3 mil')).toBeInTheDocument()
    expect(screen.getByText('Conversão geral')).toBeInTheDocument()
    expect(screen.getByText('30%')).toBeInTheDocument()
    expect(screen.getByText('Travados')).toBeInTheDocument()
    expect(screen.getByText('R$ 18 mil')).toBeInTheDocument()
  })

  it('diz quantos negócios estão travados, para o número ter significado', () => {
    renderHeader()
    expect(screen.getByText('4 negócios')).toBeInTheDocument()
  })

  it('mostra travessão na conversão sem histórico, nunca 0%', () => {
    renderHeader({ indicators: { ...indicators, overallConversionPct: null } })
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByText('0%')).not.toBeInTheDocument()
  })

  it('põe todo número em mono com tabular-nums', () => {
    renderHeader()
    const valor = screen.getByText('R$ 114,5 mil')
    expect(valor.className).toContain('font-mono')
    expect(valor.className).toContain('tabular-nums')
  })

  it('troca de pipeline e marca o favorito', async () => {
    const onSelectPipeline = vi.fn()
    const onToggleFavorite = vi.fn()
    renderHeader({ onSelectPipeline, onToggleFavorite })

    await userEvent.selectOptions(screen.getByLabelText('Selecionar pipeline'), 'p2')
    expect(onSelectPipeline).toHaveBeenCalledWith('p2')

    await userEvent.click(screen.getByRole('button', { name: 'Definir como pipeline padrão' }))
    expect(onToggleFavorite).toHaveBeenCalled()
  })
})
