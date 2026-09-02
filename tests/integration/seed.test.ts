// tests/integration/seed.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { runSeed } from '@/server/seed'

const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

describe('runSeed', () => {
  it('cria a organizacao de demonstracao com usuarios e pipeline padrao', async () => {
    const result = await runSeed(admin)
    expect(result.created).toBe(true)

    const { data: pipelines } = await admin
      .from('pipelines')
      .select('id, pipeline_stages(id)')
      .eq('organization_id', result.organizationId)

    expect(pipelines).toHaveLength(1)
    expect(pipelines![0].pipeline_stages).toHaveLength(8)

    const { data: automations } = await admin.from('automations').select('id, trigger_type').eq('organization_id', result.organizationId)
    expect(automations).toHaveLength(3)
    expect(automations!.map((a) => a.trigger_type).sort()).toEqual(['deal_idle', 'deal_won', 'lead_created'])

    const { data: deals } = await admin.from('deals').select('id').eq('organization_id', result.organizationId)
    expect(deals!.length).toBeGreaterThanOrEqual(4)

    const { data: stagesWithType } = await admin
      .from('pipeline_stages').select('name, stage_type').eq('pipeline_id', pipelines![0].id)
    expect(stagesWithType!.find((s) => s.name === 'Fechado ganho')!.stage_type).toBe('won')
    expect(stagesWithType!.find((s) => s.name === 'Fechado perdido')!.stage_type).toBe('lost')
  })

  it('e idempotente: rodar duas vezes nao duplica a organizacao', async () => {
    const first = await runSeed(admin)
    const second = await runSeed(admin)
    expect(second.created).toBe(false)
    expect(second.organizationId).toBe(first.organizationId)
  })

  // As entidades da Fase 7 (equipes, probabilidade por etapa, negocios historicos,
  // metas) sao adicionadas por um passo idempotente ("check-then-insert") que roda
  // tanto na criacao da org quanto quando ela ja existe. Por isso este teste nao
  // assume `created: true` — o projeto de nuvem compartilhado ja tem a org demo de
  // rodadas anteriores, entao aqui so chamamos runSeed (que vai criar OU
  // backfillar a org existente) e conferimos o resultado final, que deve valer
  // nos dois casos.
  it('preenche equipes, probabilidade por etapa, negocios historicos e metas (na criacao ou via backfill de uma org existente)', async () => {
    const result = await runSeed(admin)
    const organizationId = result.organizationId

    const { data: teams } = await admin
      .from('teams').select('id, name, team_members(user_id)').eq('organization_id', organizationId)
    expect(teams!.map((t) => t.name).sort()).toEqual(['Closers', 'SDR'])
    const sdr = teams!.find((t) => t.name === 'SDR')!
    const closers = teams!.find((t) => t.name === 'Closers')!
    expect(sdr.team_members).toHaveLength(1)
    expect(closers.team_members).toHaveLength(2)

    const { data: pipelines } = await admin
      .from('pipelines').select('id').eq('organization_id', organizationId).limit(1).single()
    const { data: stages } = await admin
      .from('pipeline_stages').select('name, position, probability').eq('pipeline_id', pipelines!.id).order('position')
    expect(stages!.map((s) => s.probability)).toEqual([10, 25, 45, 60, 75, 90, 100, 0])

    const { data: deals } = await admin.from('deals').select('id, source').eq('organization_id', organizationId)
    expect(deals!.length).toBeGreaterThanOrEqual(10)
    expect(deals!.some((d) => d.source !== null)).toBe(true)

    const { data: history } = await admin
      .from('deal_stage_history').select('id, deal_id, left_at').eq('organization_id', organizationId)
    expect(history!.length).toBeGreaterThanOrEqual(deals!.length)
    // ao menos um negocio tem uma cadeia rica (mais de uma linha de historico)
    const countsByDeal = new Map<string, number>()
    for (const h of history!) countsByDeal.set(h.deal_id, (countsByDeal.get(h.deal_id) ?? 0) + 1)
    expect([...countsByDeal.values()].some((n) => n > 1)).toBe(true)

    const { data: lossReasons } = await admin.from('loss_reasons').select('label').eq('organization_id', organizationId)
    expect(lossReasons!.map((l) => l.label).sort()).toEqual(
      ['Escolheu concorrente', 'Preço muito alto', 'Sem orçamento no momento'].sort()
    )

    const { data: goals } = await admin.from('goals').select('metric, scope_type, target_value').eq('organization_id', organizationId)
    expect(goals).toHaveLength(4)
    expect(goals!.map((g) => g.metric).sort()).toEqual(
      ['activities_logged', 'deals_won', 'meetings_held', 'revenue_won'].sort()
    )
    expect(goals!.find((g) => g.metric === 'deals_won')!.scope_type).toBe('team')
    expect(goals!.find((g) => g.metric === 'meetings_held')!.scope_type).toBe('user')
  })

  it('e idempotente tambem para as entidades da Fase 7: rodar de novo nao duplica equipes, metas nem negocios historicos', async () => {
    const before = await runSeed(admin)
    const organizationId = before.organizationId

    await runSeed(admin)

    const { data: teams } = await admin.from('teams').select('id').eq('organization_id', organizationId)
    expect(teams).toHaveLength(2)

    const { data: goals } = await admin.from('goals').select('id').eq('organization_id', organizationId)
    expect(goals).toHaveLength(4)

    const { data: deals } = await admin.from('deals').select('id, title').eq('organization_id', organizationId)
    const titles = deals!.map((d) => d.title)
    expect(new Set(titles).size).toBe(titles.length)
  })
})
