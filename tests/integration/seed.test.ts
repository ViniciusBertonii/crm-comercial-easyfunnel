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
})
