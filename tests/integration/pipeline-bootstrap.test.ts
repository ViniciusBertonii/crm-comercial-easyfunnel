// tests/integration/pipeline-bootstrap.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { createOrganizationWithClient } from '@/server/organizations'
import { createDefaultPipelineWithClient } from '@/server/pipelines'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

describe('createDefaultPipelineWithClient', () => {
  it('cria o pipeline com as 8 etapas padrao de vendas', async () => {
    const email = `pipeline-owner-${Date.now()}@teste.local`
    await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
    const client = createClient(url, anonKey)
    await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
    const organization = await createOrganizationWithClient(client, 'Empresa Pipeline')

    const pipeline = await createDefaultPipelineWithClient(client, organization.id, 'Vendas')

    const { data: stages } = await admin
      .from('pipeline_stages')
      .select('name, position, stage_type')
      .eq('pipeline_id', pipeline.id)
      .order('position')

    expect(stages).toHaveLength(8)
    expect(stages![0].name).toBe('Novo Lead')
    expect(stages![0].stage_type).toBe('open')
    expect(stages![6].name).toBe('Fechado ganho')
    expect(stages![6].stage_type).toBe('won')
    expect(stages![7].name).toBe('Fechado perdido')
    expect(stages![7].stage_type).toBe('lost')
  })
})
