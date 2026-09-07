// tests/integration/pipeline-bootstrap.test.ts
import { describe, it, expect } from 'vitest'
import { adminClient, takeIdentity } from '../helpers/supabase'
import { createOrganizationWithClient } from '@/server/organizations'
import { createDefaultPipelineWithClient } from '@/server/pipelines'

const admin = adminClient()

describe('createDefaultPipelineWithClient', () => {
  it('cria o pipeline com as 8 etapas padrao de vendas', async () => {
    const { client } = await takeIdentity()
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
