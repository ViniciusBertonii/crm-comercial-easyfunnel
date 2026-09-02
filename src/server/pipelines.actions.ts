'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createDefaultPipelineWithClient, createPipelineWithClient, updatePipelineWithClient, deletePipelineWithClient,
  createStageWithClient, updateStageWithClient, deleteStageWithClient, reorderStagesWithClient,
} from './pipelines'
import type { StageInput } from './pipelines'
import type { Database } from '@/types/database.types'
import type { ActionResult } from './action-result'

type Pipeline = Database['public']['Tables']['pipelines']['Row']
type PipelineStage = Database['public']['Tables']['pipeline_stages']['Row']

export async function createDefaultPipeline(
  organizationId: string,
  name: string
): Promise<ActionResult<Pipeline>> {
  try {
    const supabase = await createClient()
    const data = await createDefaultPipelineWithClient(supabase, organizationId, name)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function createPipeline(
  organizationId: string, name: string, stages: StageInput[]
): Promise<ActionResult<Pipeline>> {
  try {
    const supabase = await createClient()
    const data = await createPipelineWithClient(supabase, organizationId, name, stages)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updatePipeline(pipelineId: string, name: string): Promise<ActionResult<Pipeline>> {
  try {
    const supabase = await createClient()
    const data = await updatePipelineWithClient(supabase, pipelineId, name)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deletePipeline(pipelineId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deletePipelineWithClient(supabase, pipelineId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function createStage(pipelineId: string, name: string, position: number): Promise<ActionResult<PipelineStage>> {
  try {
    const supabase = await createClient()
    const data = await createStageWithClient(supabase, pipelineId, name, position)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateStage(
  stageId: string,
  input: Partial<{ name: string; stage_type: PipelineStage['stage_type']; position: number; probability: number | null }>
): Promise<ActionResult<PipelineStage>> {
  try {
    const supabase = await createClient()
    const data = await updateStageWithClient(supabase, stageId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteStage(stageId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteStageWithClient(supabase, stageId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function reorderStages(orderedStageIds: string[]): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await reorderStagesWithClient(supabase, orderedStageIds)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
