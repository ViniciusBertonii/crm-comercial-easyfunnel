import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'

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

describe('teams / team_members — RLS e validação', () => {
  it('org A não enxerga teams nem team_members da org B; trigger recusa membro de fora da org', async () => {
    const s = Date.now()
    await createConfirmedUser(`teams-a-${s}@teste.local`)
    const a = await signIn(`teams-a-${s}@teste.local`)
    const orgA = await createOrganizationWithClient(a, 'Teams Org A')
    const { data: mA } = await a.from('memberships').select('user_id').eq('organization_id', orgA.id).single()

    await createConfirmedUser(`teams-b-${s}@teste.local`)
    const b = await signIn(`teams-b-${s}@teste.local`)
    const orgB = await createOrganizationWithClient(b, 'Teams Org B')

    const { data: teamB } = await b.from('teams').insert({ organization_id: orgB.id, name: 'Closers' }).select().single()
    expect(teamB).toBeTruthy()

    // org A não vê o time da org B
    const { data: visibleToA } = await a.from('teams').select('id').eq('id', teamB!.id)
    expect(visibleToA).toEqual([])

    // org A não consegue inserir team_member no time da org B (RLS)
    const { error: crossInsert } = await a.from('team_members').insert({ team_id: teamB!.id, user_id: mA!.user_id })
    expect(crossInsert).not.toBeNull()

    // trigger: adicionar na org A um usuário que não é membro da org A
    const { data: teamA } = await a.from('teams').insert({ organization_id: orgA.id, name: 'SDR' }).select().single()
    const outsider = await createConfirmedUser(`teams-outsider-${s}@teste.local`)
    const { error: triggerErr } = await a.from('team_members').insert({ team_id: teamA!.id, user_id: outsider.id })
    expect(triggerErr?.message ?? '').toMatch(/membro desta organização/)

    // caminho feliz: membro real da org A entra no time
    const { error: okErr } = await a.from('team_members').insert({ team_id: teamA!.id, user_id: mA!.user_id })
    expect(okErr).toBeNull()
  }, 15_000)
})
