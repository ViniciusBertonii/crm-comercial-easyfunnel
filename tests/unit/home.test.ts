import { describe, it, expect } from 'vitest'
import { rankDealsNeedingAttention, summarizePersonalStats, type DealForAttention } from '@/lib/home'

// 31/ago/2026 12:00 local é uma segunda-feira (verificado à parte) — âncora da semana corrente
// usada no teste de summarizePersonalStats abaixo. Os fixtures de completedAt usam strings locais
// sem sufixo de fuso (ex. '2026-08-31T09:00:00'), interpretadas pelo runtime como hora local, e
// comparadas com getLocalDateISO — mesma convenção "sem conversão de fuso" já usada em
// calendar_events.starts_at. Isso é determinístico em qualquer fuso da máquina que rodar o teste,
// porque NOW e os fixtures usam a mesma interpretação local o tempo todo (nenhuma comparação
// cruza fuso), ao contrário do bug original do isOverdue — não precisa de `process.env.TZ` fixo.
const NOW = new Date(2026, 7, 31, 12, 0, 0)

function baseDeal(overrides: Partial<DealForAttention> = {}): DealForAttention {
  return {
    id: 'd1', title: 'Negócio', value: 1000, ownerId: 'u1',
    expectedCloseDate: null, stageEnteredAt: NOW.toISOString(), latestActivityAt: NOW.toISOString(),
    hasOverdueTask: false, hasUpcomingTask: true, ...overrides,
  }
}

describe('rankDealsNeedingAttention', () => {
  it('negócio sem nenhum critério não aparece', () => {
    expect(rankDealsNeedingAttention([baseDeal()], NOW)).toEqual([])
  })

  it('sem atividade recente (mais de 7 dias) dispara a badge', () => {
    const old = new Date(NOW.getTime() - 8 * 86_400_000).toISOString()
    const result = rankDealsNeedingAttention([baseDeal({ latestActivityAt: old })], NOW)
    expect(result[0].reasons).toContain('no_recent_activity')
  })

  it('negócio sem nenhuma activities histórica também conta como sem atividade recente', () => {
    const result = rankDealsNeedingAttention([baseDeal({ latestActivityAt: null })], NOW)
    expect(result[0].reasons).toContain('no_recent_activity')
  })

  it('parado na etapa há mais de 10 dias dispara a badge', () => {
    const old = new Date(NOW.getTime() - 11 * 86_400_000).toISOString()
    const result = rankDealsNeedingAttention([baseDeal({ stageEnteredAt: old })], NOW)
    expect(result[0].reasons).toContain('stuck_in_stage')
  })

  it('perto do fechamento previsto (dentro de 3 dias) dispara a badge', () => {
    const result = rankDealsNeedingAttention([baseDeal({ expectedCloseDate: '2026-09-02' })], NOW)
    expect(result[0].reasons).toContain('closing_soon')
  })

  it('fechamento previsto no passado NÃO dispara a badge de "perto do fechamento"', () => {
    const result = rankDealsNeedingAttention([baseDeal({ expectedCloseDate: '2026-08-20' })], NOW)
    expect(result.find((r) => r.deal.id === 'd1')?.reasons ?? []).not.toContain('closing_soon')
  })

  it('tarefa atrasada dispara a badge', () => {
    const result = rankDealsNeedingAttention([baseDeal({ hasOverdueTask: true })], NOW)
    expect(result[0].reasons).toContain('overdue_task')
  })

  it('sem tarefa futura agendada dispara a badge', () => {
    const result = rankDealsNeedingAttention([baseDeal({ hasUpcomingTask: false })], NOW)
    expect(result[0].reasons).toContain('no_upcoming_task')
  })

  it('alto valor (>= 1.5x a média) dispara a badge quando há pelo menos 3 negócios com valor', () => {
    const deals = [
      baseDeal({ id: 'd1', value: 100 }),
      baseDeal({ id: 'd2', value: 100 }),
      baseDeal({ id: 'd3', value: 400 }), // média = 200; 400 >= 300
    ]
    const result = rankDealsNeedingAttention(deals, NOW)
    expect(result.find((r) => r.deal.id === 'd3')?.reasons).toContain('high_value')
    expect(result.find((r) => r.deal.id === 'd1')).toBeUndefined()
  })

  it('regra de alto valor desativada com menos de 3 negócios com valor', () => {
    const deals = [baseDeal({ id: 'd1', value: 100 }), baseDeal({ id: 'd2', value: 100_000 })]
    const result = rankDealsNeedingAttention(deals, NOW)
    expect(result.find((r) => r.deal.id === 'd2')).toBeUndefined()
  })

  it('um negócio acumula várias badges e a lista é ordenada por nº de badges desc, depois valor desc', () => {
    const stuckOld = new Date(NOW.getTime() - 11 * 86_400_000).toISOString()
    const activityOld = new Date(NOW.getTime() - 8 * 86_400_000).toISOString()
    const deals = [
      baseDeal({ id: 'one-badge', value: 500, stageEnteredAt: stuckOld }),
      baseDeal({ id: 'two-badges', value: 100, stageEnteredAt: stuckOld, latestActivityAt: activityOld }),
    ]
    const result = rankDealsNeedingAttention(deals, NOW)
    expect(result.map((r) => r.deal.id)).toEqual(['two-badges', 'one-badge'])
  })
})

describe('summarizePersonalStats', () => {
  it('soma valor e conta negócios abertos', () => {
    const stats = summarizePersonalStats({
      openDeals: [{ value: 100 }, { value: null }, { value: 200 }],
      wonDeals: [], completedTasks: [],
    }, NOW)
    expect(stats.openPipelineValue).toBe(300)
    expect(stats.openDealsCount).toBe(3)
  })

  it('conta negócios ganhos só do mês corrente', () => {
    const stats = summarizePersonalStats({
      openDeals: [],
      wonDeals: [{ closedAt: '2026-08-15T10:00:00Z' }, { closedAt: '2026-07-30T10:00:00Z' }],
      completedTasks: [],
    }, NOW)
    expect(stats.wonThisMonth).toBe(1)
  })

  it('conta tarefas concluídas só da semana corrente (segunda a domingo)', () => {
    // NOW = segunda 31/ago/2026. Semana corrente: 31/ago a 06/set.
    const stats = summarizePersonalStats({
      openDeals: [], wonDeals: [],
      completedTasks: [
        { completedAt: '2026-08-31T09:00:00' }, // hoje, dentro
        { completedAt: '2026-09-06T23:00:00' }, // domingo, dentro
        { completedAt: '2026-08-30T09:00:00' }, // domingo anterior, fora
        { completedAt: '2026-09-07T00:00:00' }, // próxima segunda, fora
      ],
    }, NOW)
    expect(stats.completedThisWeek).toBe(2)
  })
})
