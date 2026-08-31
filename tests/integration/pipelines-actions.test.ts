// tests/integration/pipelines-actions.test.ts
import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  createPipelineWithClient, updatePipelineWithClient, deletePipelineWithClient,
  createStageWithClient, updateStageWithClient, deleteStageWithClient, reorderStagesWithClient,
  listPipelinesWithClient,
} from '@/server/pipelines'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}

async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('pipelines: CRUD via funções puras', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`pipeact-a-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`pipeact-a-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'PipeAct Org', org_slug: `pipeact-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
  })

  it('rejeita criar um pipeline sem exatamente uma etapa "won" e uma "lost"', async () => {
    await expect(
      createPipelineWithClient(client as never, orgId, 'Sem fechamento', [{ name: 'Aberta', stage_type: 'open' }])
    ).rejects.toThrow('O pipeline precisa de exatamente uma etapa "ganho" e uma "perdido".')
  })

  it('cria um pipeline com as etapas informadas', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Vendas Novas', [
      { name: 'Aberta', stage_type: 'open' },
      { name: 'Ganho', stage_type: 'won' },
      { name: 'Perdido', stage_type: 'lost' },
    ])
    expect(pipeline.name).toBe('Vendas Novas')

    const pipelines = await listPipelinesWithClient(client as never, orgId)
    const created = pipelines.find((p) => p.id === pipeline.id)
    expect(created?.pipeline_stages).toHaveLength(3)
  })

  it('atualiza o nome do pipeline', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Pipeline Original', [
      { name: 'Aberta', stage_type: 'open' }, { name: 'Ganho', stage_type: 'won' }, { name: 'Perdido', stage_type: 'lost' },
    ])
    const updated = await updatePipelineWithClient(client as never, pipeline.id, 'Pipeline Renomeado')
    expect(updated.name).toBe('Pipeline Renomeado')
  })

  it('cria, atualiza, reordena e exclui uma etapa', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Pipeline Etapas', [
      { name: 'Aberta', stage_type: 'open' }, { name: 'Ganho', stage_type: 'won' }, { name: 'Perdido', stage_type: 'lost' },
    ])
    const stages = await listPipelinesWithClient(client as never, orgId)
    const openStage = stages.find((p) => p.id === pipeline.id)!.pipeline_stages.find((s) => s.stage_type === 'open')!

    const newStage = await createStageWithClient(client as never, pipeline.id, 'Etapa Extra', 3)
    expect(newStage.name).toBe('Etapa Extra')

    const updatedStage = await updateStageWithClient(client as never, newStage.id, { name: 'Etapa Extra Editada' })
    expect(updatedStage.name).toBe('Etapa Extra Editada')

    await reorderStagesWithClient(client as never, [newStage.id, openStage.id])
    const { data: reordered } = await client.from('pipeline_stages').select('id, position').eq('id', newStage.id).single()
    expect(reordered?.position).toBe(0)

    await deleteStageWithClient(client as never, newStage.id)
    const { data: deleted } = await client.from('pipeline_stages').select('*').eq('id', newStage.id)
    expect(deleted).toEqual([])
  })

  it('exclui um pipeline sem negócios', async () => {
    const pipeline = await createPipelineWithClient(client as never, orgId, 'Pipeline Descartável', [
      { name: 'Aberta', stage_type: 'open' }, { name: 'Ganho', stage_type: 'won' }, { name: 'Perdido', stage_type: 'lost' },
    ])
    await deletePipelineWithClient(client as never, pipeline.id)
    const { data } = await client.from('pipelines').select('*').eq('id', pipeline.id)
    expect(data).toEqual([])
  })
})
