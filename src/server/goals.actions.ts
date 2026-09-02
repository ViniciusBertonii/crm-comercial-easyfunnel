'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createGoalWithClient,
  updateGoalWithClient,
  deleteGoalWithClient,
} from './goals'
import type { GoalInput } from './goals'
import type { ActionResult } from './action-result'

export async function createGoal(input: GoalInput): Promise<ActionResult<{ id: string }>> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser()
    if (error || !user) return { ok: false, message: 'Sessão expirada. Faça login novamente.' }
    const data = await createGoalWithClient(supabase, input, user.id)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function updateGoal(
  goalId: string,
  input: Partial<GoalInput>,
): Promise<ActionResult<{ id: string }>> {
  try {
    const supabase = await createClient()
    const data = await updateGoalWithClient(supabase, goalId, input)
    return { ok: true, data }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}

export async function deleteGoal(goalId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteGoalWithClient(supabase, goalId)
    return { ok: true, data: null }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Erro desconhecido.' }
  }
}
