// tests/integration/pipeline-stage-probability.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createPipelineWithClient,
  createStageWithClient,
  updateStageWithClient,
  listPipelinesWithClient,
} from '@/server/pipelines'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('pipeline_stages.probability', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  let pipelineId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`psprob-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`psprob-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'PSProb Org', org_slug: `psprob-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    const pipeline = await createPipelineWithClient(client as never, orgId, 'Vendas Prob', [
      { name: 'Aberta', stage_type: 'open', probability: 30 },
      { name: 'Ganho', stage_type: 'won' },
      { name: 'Perdido', stage_type: 'lost' },
    ])
    pipelineId = pipeline.id
  })

  it('cria etapa com probability via createPipelineWithClient', async () => {
    const pipelines = await listPipelinesWithClient(client as never, orgId)
    const stage = pipelines
      .find((p) => p.id === pipelineId)!
      .pipeline_stages.find((s) => s.name === 'Aberta')!
    expect(stage.probability).toBe(30)
  })

  it('createStageWithClient grava probability quando fornecido', async () => {
    const stage = await createStageWithClient(client as never, pipelineId, 'Qualificado', 3, 55)
    expect(stage.probability).toBe(55)
  })

  it('createStageWithClient deixa probability nula quando omitido', async () => {
    const stage = await createStageWithClient(client as never, pipelineId, 'Sem prob', 4)
    expect(stage.probability).toBeNull()
  })

  it('updateStageWithClient grava probability', async () => {
    const stage = await createStageWithClient(client as never, pipelineId, 'Update Alvo', 5)
    const updated = await updateStageWithClient(client as never, stage.id, { probability: 75 })
    expect(updated.probability).toBe(75)
  })

  it('updateStageWithClient com probability: null limpa o valor', async () => {
    const stage = await createStageWithClient(client as never, pipelineId, 'Limpar Alvo', 6, 40)
    expect(stage.probability).toBe(40)
    const cleared = await updateStageWithClient(client as never, stage.id, { probability: null })
    expect(cleared.probability).toBeNull()
  })

  it('rejeita probability fora do intervalo 0–100 (check constraint)', async () => {
    const stage = await createStageWithClient(client as never, pipelineId, 'Invalido Alvo', 7)
    await expect(
      updateStageWithClient(client as never, stage.id, { probability: 150 })
    ).rejects.toThrow()
  })
})
