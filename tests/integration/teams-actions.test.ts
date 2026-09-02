import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import {
  listTeamsWithClient, createTeamWithClient, addTeamMemberWithClient,
  removeTeamMemberWithClient, deleteTeamWithClient, resolveTeamMemberIdsWithClient,
} from '@/server/teams'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
  if (error) throw error
  return data.user!
}
function anon() {
  return createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
}
async function signIn(email: string) {
  const c = anon()
  const { error } = await c.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return c
}

describe('teams server layer', () => {
  it('cria time, adiciona/remove membros, lista com nomes, resolve memberIds', async () => {
    const s = Date.now()
    await createConfirmedUser(`tsl-admin-${s}@teste.local`)
    const a = await signIn(`tsl-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(a, 'TSL Org')
    const { data: m } = await a.from('memberships').select('user_id').eq('organization_id', org.id).single()

    const team = await createTeamWithClient(a, org.id, 'Closers')
    await addTeamMemberWithClient(a, team.id, m!.user_id)

    const listed = await listTeamsWithClient(a, org.id)
    expect(listed).toHaveLength(1)
    expect(listed[0].members.map((x) => x.userId)).toEqual([m!.user_id])

    expect(await resolveTeamMemberIdsWithClient(a, team.id)).toEqual([m!.user_id])

    await removeTeamMemberWithClient(a, team.id, m!.user_id)
    expect((await listTeamsWithClient(a, org.id))[0].members).toEqual([])

    await deleteTeamWithClient(a, team.id)
    expect(await listTeamsWithClient(a, org.id)).toEqual([])
  }, 15_000)
})
