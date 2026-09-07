import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { fetchAllRows } from '@/server/reports/pagination'

export type TeamWithMembers = {
  id: string
  name: string
  members: { userId: string; name: string | null; email: string | null }[]
}

export async function listTeamsWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<TeamWithMembers[]> {
  const { data, error } = await supabase
    .from('teams')
    .select('id, name, team_members(user_id, profiles(full_name, email))')
    .eq('organization_id', organizationId)
    .order('name')
  if (error) throw new Error('Não foi possível carregar as equipes.')
  return (data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    members: (t.team_members ?? []).map((tm) => ({
      userId: tm.user_id,
      name: tm.profiles?.full_name ?? null,
      email: tm.profiles?.email ?? null,
    })),
  }))
}

export async function createTeamWithClient(supabase: SupabaseClient<Database>, organizationId: string, name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Informe um nome para a equipe.')
  const { data, error } = await supabase
    .from('teams').insert({ organization_id: organizationId, name: trimmed }).select('id, name').single()
  if (error) throw new Error(error.code === '23505' ? 'Já existe uma equipe com esse nome.' : 'Não foi possível criar a equipe.')
  return data
}

export async function renameTeamWithClient(supabase: SupabaseClient<Database>, teamId: string, name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Informe um nome para a equipe.')
  const { error } = await supabase.from('teams').update({ name: trimmed }).eq('id', teamId)
  if (error) throw new Error(error.code === '23505' ? 'Já existe uma equipe com esse nome.' : 'Não foi possível renomear a equipe.')
}

export async function deleteTeamWithClient(supabase: SupabaseClient<Database>, teamId: string) {
  const { error } = await supabase.from('teams').delete().eq('id', teamId)
  if (error) throw new Error('Não foi possível excluir a equipe.')
}

export async function addTeamMemberWithClient(supabase: SupabaseClient<Database>, teamId: string, userId: string) {
  const { error } = await supabase.from('team_members').insert({ team_id: teamId, user_id: userId })
  if (error) throw new Error(error.code === '23505' ? 'Esse usuário já está na equipe.' : 'Não foi possível adicionar o membro.')
}

export async function removeTeamMemberWithClient(supabase: SupabaseClient<Database>, teamId: string, userId: string) {
  const { error } = await supabase.from('team_members').delete().eq('team_id', teamId).eq('user_id', userId)
  if (error) throw new Error('Não foi possível remover o membro.')
}

/**
 * Membros de uma equipe, em ordem ESTÁVEL (`user_id`). A ordem é load-bearing: a RPC
 * `automation_reassign` faz round-robin indexando o array por posição e guarda
 * `last_assigned_index` entre execuções — sem `order by`, o Postgres não promete ordem
 * nenhuma e o rodízio passa a repetir um membro e pular outro. Também deixa determinístico
 * o `ownerIds` do filtro de equipe nos relatórios e o escopo das metas de equipe.
 *
 * Aceita um `teamId` único (retorna `string[]`) OU uma lista de `teamIds` (retorna
 * `Map<teamId, string[]>`) — UMA implementação só, sempre pela query em lote
 * (`.in('team_id', teamIds)`); o caso de um único id apenas embrulha/desembrulha o `Map`.
 * A forma em lote existe para resolver os membros de TODOS os times distintos referenciados
 * por um conjunto de metas numa única query, em vez de uma consulta por meta quando várias
 * apontam pro mesmo time (Fase 8.2 — Item 3, absorvido de `resolveTeamMemberIdsForGoals` na
 * Fase 8.4 — Task 15).
 */
export async function resolveTeamMemberIdsWithClient(
  supabase: SupabaseClient<Database>,
  teamId: string,
): Promise<string[]>
export async function resolveTeamMemberIdsWithClient(
  supabase: SupabaseClient<Database>,
  teamIds: string[],
): Promise<Map<string, string[]>>
export async function resolveTeamMemberIdsWithClient(
  supabase: SupabaseClient<Database>,
  teamIdOrIds: string | string[],
): Promise<string[] | Map<string, string[]>> {
  const batch = Array.isArray(teamIdOrIds)
  const teamIds = batch ? teamIdOrIds : [teamIdOrIds]

  const map = new Map<string, string[]>()
  if (teamIds.length === 0) return batch ? map : []

  let rows: { team_id: string; user_id: string }[]
  try {
    rows = await fetchAllRows(() =>
      supabase
        .from('team_members')
        .select('team_id, user_id')
        .in('team_id', teamIds)
        .order('team_id', { ascending: true })
        .order('user_id', { ascending: true }),
    )
  } catch {
    throw new Error('Não foi possível carregar os membros da equipe.')
  }

  for (const row of rows) {
    const arr = map.get(row.team_id)
    if (arr) arr.push(row.user_id)
    else map.set(row.team_id, [row.user_id])
  }
  for (const id of teamIds) if (!map.has(id)) map.set(id, [])

  return batch ? map : (map.get(teamIds[0]) ?? [])
}

/**
 * Ids que o escopo 'team' de §39 torna visíveis para `viewerId`: todo mundo que compartilha
 * pelo menos uma equipe com ele, mais ele próprio. Espelha exatamente o ramo `= 'team'` de
 * `record_visible_to_current_user` — se as duas definições divergirem, o relatório volta a
 * mostrar um recorte diferente do que a RLS entrega.
 *
 * O viewer entra na lista mesmo sem equipe nenhuma, porque a função SQL também o libera
 * incondicionalmente (`p_owner_id = auth.uid()`).
 */
export async function resolveTeammateIdsWithClient(
  supabase: SupabaseClient<Database>,
  viewerId: string,
): Promise<string[]> {
  let teamRows: { team_id: string }[]
  try {
    teamRows = await fetchAllRows(() =>
      supabase.from('team_members').select('team_id').eq('user_id', viewerId).order('team_id', { ascending: true }),
    )
  } catch {
    throw new Error('Não foi possível carregar as equipes do usuário.')
  }

  const teamIds = [...new Set(teamRows.map((r) => r.team_id))]
  if (teamIds.length === 0) return [viewerId]

  const byTeam = await resolveTeamMemberIdsWithClient(supabase, teamIds)
  const ids = new Set<string>([viewerId])
  for (const members of byTeam.values()) for (const id of members) ids.add(id)
  return [...ids]
}
