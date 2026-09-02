'use server'

import { createClient } from '@/lib/supabase/server'
import {
  createTeamWithClient, renameTeamWithClient, deleteTeamWithClient,
  addTeamMemberWithClient, removeTeamMemberWithClient,
} from './teams'
import type { ActionResult } from './action-result'

export async function createTeam(organizationId: string, name: string): Promise<ActionResult<{ id: string; name: string }>> {
  try {
    const supabase = await createClient()
    return { ok: true, data: await createTeamWithClient(supabase, organizationId, name) }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function renameTeam(teamId: string, name: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await renameTeamWithClient(supabase, teamId, name)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function deleteTeam(teamId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await deleteTeamWithClient(supabase, teamId)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function addTeamMember(teamId: string, userId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await addTeamMemberWithClient(supabase, teamId, userId)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}

export async function removeTeamMember(teamId: string, userId: string): Promise<ActionResult<null>> {
  try {
    const supabase = await createClient()
    await removeTeamMemberWithClient(supabase, teamId, userId)
    return { ok: true, data: null }
  } catch (e) { return { ok: false, message: e instanceof Error ? e.message : 'Erro desconhecido.' } }
}
