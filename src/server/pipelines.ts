import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

type StageType = Database['public']['Enums']['pipeline_stage_type']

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
