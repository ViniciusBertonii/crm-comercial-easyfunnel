'use server'

import { createClient } from '@/lib/supabase/server'
import { createTaskWithClient, updateTaskWithClient, deleteTaskWithClient } from './tasks'
import type { TaskInput, TaskUpdateInput } from './tasks'
import type { ActionResult } from './action-result'
import type { Database } from '@/types/database.types'

type Task = Database['public']['Tables']['tasks']['Row']

export async function createTask(organizationId: string, input: TaskInput): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    const data = await createTaskWithClient(supabase, organizationId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateTask(taskId: string, input: Partial<TaskUpdateInput>): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    const data = await updateTaskWithClient(supabase, taskId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteTask(taskId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteTaskWithClient(supabase, taskId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function completeTask(
  taskId: string, activityResult?: string, activityObservations?: string
): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    // `<TaskCompleteDialog>` sempre chama isto com strings (possivelmente vazias, nunca
    // undefined) — normalizar string vazia para undefined aqui é o que faz o parâmetro RPC virar
    // SQL NULL de verdade (supabase-js/PostgREST omite do payload uma chave com valor undefined),
    // que é a condição que `complete_task` usa pra decidir se gera uma Activity (Task 7).
    const { data, error } = await supabase.rpc('complete_task', {
      p_task_id: taskId, p_activity_result: activityResult || undefined, p_activity_observations: activityObservations || undefined,
    })
    if (error) throw new Error(error.message)
    return { ok: true, data: data as Task }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function rescheduleTask(taskId: string, dueDate: string, dueTime?: string): Promise<ActionResult<Task>> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('reschedule_task', {
      p_task_id: taskId, p_due_date: dueDate, p_due_time: dueTime,
    })
    if (error) throw new Error(error.message)
    return { ok: true, data: data as Task }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
