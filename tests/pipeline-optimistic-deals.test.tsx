import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useOptimisticDeals } from '@/components/pipeline/use-optimistic-deals'
import type { BoardDeal } from '@/lib/pipeline/board'

function deal(id: string, stageId: string): BoardDeal {
  return {
    id, title: 'N', stageId, clientName: 'C', value: 10, ownerName: null,
    stageEnteredAt: '2026-09-01T00:00:00.000Z', reasons: [], nextTask: null, unreadCount: 0, tags: [],
  }
}

describe('useOptimisticDeals', () => {
  it('move o cartão na hora e mantém quando a action responde ok', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    const { result } = renderHook(() => useOptimisticDeals([deal('a', 's1')], onMoveDeal))

    await act(async () => { await result.current.move('a', 's2') })

    expect(result.current.deals[0].stageId).toBe('s2')
    expect(result.current.error).toBe('')
    expect(onMoveDeal).toHaveBeenCalledWith('a', 's2', undefined)
  })

  it('volta o cartão e mostra a mensagem quando a action responde ok: false', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: false, message: 'Etapa bloqueada.' })
    const { result } = renderHook(() => useOptimisticDeals([deal('a', 's1')], onMoveDeal))

    await act(async () => { await result.current.move('a', 's2') })

    expect(result.current.deals[0].stageId).toBe('s1')
    expect(result.current.error).toBe('Etapa bloqueada.')
  })

  it('passa o motivo da perda adiante', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    const { result } = renderHook(() => useOptimisticDeals([deal('a', 's1')], onMoveDeal))
    await act(async () => { await result.current.move('a', 'perdido', 'motivo-1') })
    expect(onMoveDeal).toHaveBeenCalledWith('a', 'perdido', 'motivo-1')
  })

  it('adota os dados novos do servidor quando eles chegam', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    const { result, rerender } = renderHook(
      ({ deals }) => useOptimisticDeals(deals, onMoveDeal),
      { initialProps: { deals: [deal('a', 's1')] } },
    )
    rerender({ deals: [deal('a', 's3')] })
    await waitFor(() => expect(result.current.deals[0].stageId).toBe('s3'))
  })

  it('não deixa uma intenção antiga ressuscitar o cartão quando ele volta à etapa de origem', async () => {
    const onMoveDeal = vi.fn().mockResolvedValue({ ok: true, data: null })
    const { result, rerender } = renderHook(
      ({ deals }) => useOptimisticDeals(deals, onMoveDeal),
      { initialProps: { deals: [deal('a', 's1')] } },
    )

    await act(async () => { await result.current.move('a', 's2') })
    expect(result.current.deals[0].stageId).toBe('s2')

    // O servidor confirma o destino: a intenção some.
    rerender({ deals: [deal('a', 's2')] })
    await waitFor(() => expect(result.current.deals[0].stageId).toBe('s2'))

    // Alguém devolve o negócio para a etapa de origem: sem a intenção velha
    // no caminho, o servidor manda e o hook mostra s1.
    rerender({ deals: [deal('a', 's1')] })
    await waitFor(() => expect(result.current.deals[0].stageId).toBe('s1'))
  })
})
