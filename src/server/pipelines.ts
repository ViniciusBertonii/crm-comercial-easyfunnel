import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type StageType = Database['public']['Enums']['pipeline_stage_type']

const DEFAULT_STAGES: { name: string; stageType: StageType }[] = [
  { name: 'Novo Lead', stageType: 'open' },
  { name: 'Contato realizado', stageType: 'open' },
  { name: 'Qualificado', stageType: 'open' },
  { name: 'Reunião agendada', stageType: 'open' },
  { name: 'Proposta enviada', stageType: 'open' },
  { name: 'Negociação', stageType: 'open' },
  { name: 'Fechado ganho', stageType: 'won' },
  { name: 'Fechado perdido', stageType: 'lost' },
]

export async function createDefaultPipelineWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  name: string
) {
  const { data: pipeline, error: pipelineError } = await supabase
    .from('pipelines')
    .insert({ organization_id: organizationId, name })
    .select()
    .single()

  if (pipelineError) throw new Error('Não foi possível criar o pipeline.')

  const stagesPayload = DEFAULT_STAGES.map((stage, index) => ({
    pipeline_id: pipeline.id,
    name: stage.name,
    position: index,
    stage_type: stage.stageType,
  }))

  const { error: stagesError } = await supabase.from('pipeline_stages').insert(stagesPayload)
  if (stagesError) throw new Error('Não foi possível criar as etapas do pipeline.')

  return pipeline
}

export type StageInput = { name: string; stage_type?: StageType; probability?: number | null }

export async function createPipelineWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  name: string,
  stages: StageInput[]
) {
  const wonCount = stages.filter((s) => s.stage_type === 'won').length
  const lostCount = stages.filter((s) => s.stage_type === 'lost').length
  if (wonCount !== 1 || lostCount !== 1) {
    throw new Error('O pipeline precisa de exatamente uma etapa "ganho" e uma "perdido".')
  }

  const { data: pipeline, error: pipelineError } = await supabase
    .from('pipelines')
    .insert({ organization_id: organizationId, name })
    .select()
    .single()
  if (pipelineError) throw new Error('Não foi possível criar o pipeline.')

  const stagesPayload = stages.map((stage, index) => ({
    pipeline_id: pipeline.id, name: stage.name, position: index, stage_type: stage.stage_type ?? 'open',
    ...(stage.probability != null ? { probability: stage.probability } : {}),
  }))
  const { error: stagesError } = await supabase.from('pipeline_stages').insert(stagesPayload)
  if (stagesError) throw new Error('Não foi possível criar as etapas do pipeline.')

  return pipeline
}

export async function updatePipelineWithClient(supabase: SupabaseClient<Database>, pipelineId: string, name: string) {
  const { data, error } = await supabase.from('pipelines').update({ name }).eq('id', pipelineId).select().single()
  if (error) throw new Error('Não foi possível atualizar o pipeline.')
  return data
}

export async function deletePipelineWithClient(supabase: SupabaseClient<Database>, pipelineId: string) {
  const { data, error } = await supabase.from('pipelines').delete().eq('id', pipelineId).select()
  if (error) throw new Error(error.message)
  if (!data || data.length === 0) throw new Error('Pipeline não encontrado.')
}

export async function createStageWithClient(
  supabase: SupabaseClient<Database>,
  pipelineId: string,
  name: string,
  position: number,
  probability?: number | null
) {
  const { data, error } = await supabase
    .from('pipeline_stages')
    .insert({
      pipeline_id: pipelineId,
      name,
      position,
      stage_type: 'open',
      ...(probability != null ? { probability } : {}),
    })
    .select()
    .single()
  if (error) throw new Error('Não foi possível criar a etapa.')
  return data
}

export async function updateStageWithClient(
  supabase: SupabaseClient<Database>,
  stageId: string,
  input: Partial<{ name: string; stage_type: StageType; position: number; probability: number | null }>
) {
  const { data, error } = await supabase.from('pipeline_stages').update(input).eq('id', stageId).select().single()
  if (error) throw new Error(error.message)
  return data
}

export async function deleteStageWithClient(supabase: SupabaseClient<Database>, stageId: string) {
  const { data, error } = await supabase.from('pipeline_stages').delete().eq('id', stageId).select()
  if (error) throw new Error('Não foi possível excluir a etapa. Verifique se não há negócios nela.')
  if (!data || data.length === 0) throw new Error('Etapa não encontrada.')
}

export async function reorderStagesWithClient(supabase: SupabaseClient<Database>, orderedStageIds: string[]) {
  await Promise.all(
    orderedStageIds.map((id, index) => supabase.from('pipeline_stages').update({ position: index }).eq('id', id))
  )
}

export async function listPipelinesWithClient(supabase: SupabaseClient<Database>, organizationId: string) {
  const { data, error } = await supabase
    .from('pipelines')
    .select('*, pipeline_stages(*)')
    .eq('organization_id', organizationId)
    .order('created_at')
  if (error) throw new Error('Não foi possível carregar os pipelines.')
  return data
}
