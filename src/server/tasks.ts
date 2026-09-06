import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { throwUpdateError } from './visibility-errors'

export type TaskInput = {
  title: string
  type: Database['public']['Enums']['task_type']
  owner_id?: string | null
  lead_id?: string | null
  contact_id?: string | null
  company_id?: string | null
  deal_id?: string | null
  due_date?: string | null
  due_time?: string | null
  priority?: Database['public']['Enums']['task_priority']
  description?: string
}

// due_date/due_time ficam de fora de update comum: reagendar só pode acontecer via RPC
// reschedule_task (Task 8), nunca por edição direta do registro — mesmo raciocínio de
// DealUpdateInput excluir stage_id/pipeline_id na Fase 2.
export type TaskUpdateInput = Omit<TaskInput, 'due_date' | 'due_time'>

export async function createTaskWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  input: TaskInput
) {
  const { data, error } = await supabase
    .from('tasks')
    .insert({ organization_id: organizationId, ...input })
    .select()
    .single()

  if (error) throw new Error('Não foi possível criar a tarefa.')
  return data
}

export async function updateTaskWithClient(
  supabase: SupabaseClient<Database>,
  taskId: string,
  input: Partial<TaskUpdateInput>
) {
  // Defesa em profundidade: o tipo já exclui due_date/due_time, mas removemos em runtime também,
  // para o caso de um chamador em JS puro (sem checagem de tipo) enviá-los mesmo assim.
  const { due_date: _dueDate, due_time: _dueTime, ...safeInput } = input as Partial<TaskInput>

  const { data, error } = await supabase
    .from('tasks')
    .update(safeInput)
    .eq('id', taskId)
    .select()
    .single()

  if (error) throwUpdateError(error, 'Não foi possível atualizar a tarefa.')
  return data
}

export async function deleteTaskWithClient(supabase: SupabaseClient<Database>, taskId: string) {
  const { data, error } = await supabase.from('tasks').delete().eq('id', taskId).select()
  if (error) throw new Error('Não foi possível excluir a tarefa.')
  if (!data || data.length === 0) throw new Error('Tarefa não encontrada.')
}
