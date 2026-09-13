import { describe, expect, it } from 'vitest'
import {
  STALLED_REASONS,
  isDealStalled,
  computeStageWidths,
  sortStageDeals,
  dropIndex,
  daysSince,
  applyOptimisticMove,
  type BoardDeal,
} from '@/lib/pipeline/board'

function deal(over: Partial<BoardDeal> & { id: string }): BoardDeal {
  return {
    id: over.id,
    title: 'Negócio',
    stageId: 'stage-1',
    clientName: 'Cliente',
    value: 0,
    ownerName: null,
    stageEnteredAt: '2026-09-01T00:00:00.000Z',
    reasons: [],
    nextTask: null,
    unreadCount: 0,
    tags: [],
    ...over,
  }
}

describe('isDealStalled', () => {
  it('marca parado, sem atividade e tarefa atrasada', () => {
    expect(STALLED_REASONS).toEqual(['stuck_in_stage', 'no_recent_activity', 'overdue_task'])
    expect(isDealStalled(['stuck_in_stage'])).toBe(true)
    expect(isDealStalled(['no_recent_activity'])).toBe(true)
    expect(isDealStalled(['overdue_task'])).toBe(true)
  })

  it('não marca as razões que são só contexto', () => {
    expect(isDealStalled([])).toBe(false)
    expect(isDealStalled(['closing_soon', 'high_value', 'no_upcoming_task'])).toBe(false)
  })
})

describe('computeStageWidths', () => {
  it('reparte só o espaço que sobra depois dos mínimos, proporcional ao valor', () => {
    // 3 etapas, mínimo 272 => 816 de mínimo; sobram 300 para repartir em 50/30/20.
    expect(computeStageWidths([500, 300, 200], 1116, 272)).toEqual([422, 362, 332])
  })

  it('deixa no mínimo a etapa com valor zero', () => {
    expect(computeStageWidths([100, 0], 744, 272)).toEqual([472, 272])
  })

  it('deixa todas no mínimo quando nenhuma tem valor', () => {
    expect(computeStageWidths([0, 0], 1000, 272)).toEqual([272, 272])
  })

  it('deixa todas no mínimo quando o espaço não cabe (o quadro rola)', () => {
    expect(computeStageWidths([500, 300, 200], 400, 272)).toEqual([272, 272, 272])
  })

  it('devolve lista vazia sem etapas', () => {
    expect(computeStageWidths([], 1000, 272)).toEqual([])
  })

  it('nunca perde nem cria pixel: a soma bate com o disponível', () => {
    const widths = computeStageWidths([7, 11, 13], 1000, 272)
    expect(widths.reduce((a, b) => a + b, 0)).toBe(1000)
  })
})

describe('sortStageDeals', () => {
  it('põe quem pede atenção primeiro e depois ordena por maior valor', () => {
    const deals = [
      deal({ id: 'calmo-alto', value: 900 }),
      deal({ id: 'parado-baixo', value: 100, reasons: ['stuck_in_stage'] }),
      deal({ id: 'calmo-baixo', value: 50 }),
      deal({ id: 'parado-alto', value: 500, reasons: ['overdue_task'] }),
    ]
    expect(sortStageDeals(deals).map((d) => d.id)).toEqual([
      'parado-alto', 'parado-baixo', 'calmo-alto', 'calmo-baixo',
    ])
  })

  it('trata valor nulo como zero e desempata por id para ser estável', () => {
    const deals = [deal({ id: 'b', value: null }), deal({ id: 'a', value: null })]
    expect(sortStageDeals(deals).map((d) => d.id)).toEqual(['a', 'b'])
  })

  it('não altera a lista recebida', () => {
    const deals = [deal({ id: 'a', value: 1 }), deal({ id: 'b', value: 2 })]
    sortStageDeals(deals)
    expect(deals.map((d) => d.id)).toEqual(['a', 'b'])
  })
})

describe('dropIndex', () => {
  it('devolve a posição exata em que o cartão vai ficar na coluna de destino', () => {
    const destino = [
      deal({ id: 'x', value: 800, reasons: ['stuck_in_stage'] }),
      deal({ id: 'y', value: 600 }),
      deal({ id: 'z', value: 100 }),
    ]
    expect(dropIndex(destino, deal({ id: 'novo', value: 300 }))).toBe(2)
    expect(dropIndex(destino, deal({ id: 'novo', value: 900, reasons: ['overdue_task'] }))).toBe(0)
    expect(dropIndex(destino, deal({ id: 'novo', value: 1 }))).toBe(3)
  })

  it('devolve 0 numa coluna vazia', () => {
    expect(dropIndex([], deal({ id: 'novo', value: 10 }))).toBe(0)
  })
})

describe('daysSince', () => {
  it('conta dias inteiros completos', () => {
    const now = new Date('2026-09-13T12:00:00.000Z')
    expect(daysSince('2026-09-13T11:00:00.000Z', now)).toBe(0)
    expect(daysSince('2026-09-12T11:00:00.000Z', now)).toBe(1)
    expect(daysSince('2026-08-14T12:00:00.000Z', now)).toBe(30)
  })

  it('devolve 0 para data futura ou inválida', () => {
    const now = new Date('2026-09-13T12:00:00.000Z')
    expect(daysSince('2026-09-20T00:00:00.000Z', now)).toBe(0)
    expect(daysSince('nao-e-data', now)).toBe(0)
  })
})

describe('applyOptimisticMove', () => {
  it('muda a etapa do cartão sem tocar nos outros', () => {
    const deals = [deal({ id: 'a', stageId: 's1' }), deal({ id: 'b', stageId: 's1' })]
    const moved = applyOptimisticMove(deals, 'a', 's2')
    expect(moved.find((d) => d.id === 'a')!.stageId).toBe('s2')
    expect(moved.find((d) => d.id === 'b')!.stageId).toBe('s1')
  })

  it('não altera a lista recebida, para a reversão ter o que restaurar', () => {
    const deals = [deal({ id: 'a', stageId: 's1' })]
    applyOptimisticMove(deals, 'a', 's2')
    expect(deals[0].stageId).toBe('s1')
  })

  it('ignora id desconhecido', () => {
    const deals = [deal({ id: 'a', stageId: 's1' })]
    expect(applyOptimisticMove(deals, 'nao-existe', 's2')).toEqual(deals)
  })
})
