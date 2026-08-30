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
  })

  it('e idempotente: rodar duas vezes nao duplica a organizacao', async () => {
    const first = await runSeed(admin)
    const second = await runSeed(admin)
    expect(second.created).toBe(false)
    expect(second.organizationId).toBe(first.organizationId)
  })
})
