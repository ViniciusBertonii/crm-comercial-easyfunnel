import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database.types'

const DEFAULT_STAGES = [
  'Novo Lead',
  'Contato realizado',
  'Qualificado',
  'Reunião agendada',
  'Proposta enviada',
  'Negociação',
  'Fechado ganho',
  'Fechado perdido',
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

  const stagesPayload = DEFAULT_STAGES.map((stageName, index) => ({
    pipeline_id: pipeline.id,
    name: stageName,
    position: index,
  }))

  const { error: stagesError } = await supabase.from('pipeline_stages').insert(stagesPayload)
  if (stagesError) throw new Error('Não foi possível criar as etapas do pipeline.')

  return pipeline
}

export async function createDefaultPipeline(organizationId: string, name: string) {
  'use server'
  const supabase = await createClient()
  return createDefaultPipelineWithClient(supabase, organizationId, name)
}
