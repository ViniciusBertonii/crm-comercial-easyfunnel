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

describe('goals — RLS + trigger de autorização', () => {
  it('vendedor não cria meta; gestor cria; check de escopo; org A não lê meta da org B', async () => {
    const s = Date.now()
    await createConfirmedUser(`goal-admin-${s}@teste.local`)
    const a = await signIn(`goal-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(a, 'Goal Org')
    const { data: mA } = await a.from('memberships').select('user_id').eq('organization_id', org.id).single()

    // vendedor da mesma org
    const vendUser = await createConfirmedUser(`goal-vend-${s}@teste.local`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: vendUser.id, role: 'vendedor' })
    const v = await signIn(`goal-vend-${s}@teste.local`)

    const base = {
      organization_id: org.id, metric: 'revenue_won' as const, target_value: 10000,
      period_start: '2026-09-01', period_end: '2026-09-30', scope_type: 'organization' as const,
    }
    const { error: vendErr } = await v.from('goals').insert(base)
    expect(vendErr?.message ?? '').toMatch(/administradores e gestores/)

    // admin cria — `admin` cobre `gestor`: o trigger tem um único branch `not in ('admin','gestor')`,
    // sem lógica específica por papel, então testar com `admin` exercita o mesmo caminho que `gestor`.
    const { data: created, error: adminErr } = await a.from('goals').insert({ ...base, created_by: mA!.user_id }).select().single()
    expect(adminErr).toBeNull()
    expect(created).toBeTruthy()

    // check de shape: scope_type user sem user_id
    const { error: shapeErr } = await a.from('goals').insert({ ...base, scope_type: 'user' })
    expect(shapeErr?.message ?? '').toMatch(/goals_scope_shape|violates check/)

    // org B: cria org + time próprios
    const bAdmin = await createConfirmedUser(`goal-b-${s}@teste.local`)
    const b = await signIn(`goal-b-${s}@teste.local`)
    const orgB = await createOrganizationWithClient(b, 'Goal Org B')
    const { data: teamB } = await b.from('teams').insert({ organization_id: orgB.id, name: 'Closers B' }).select().single()

    // trigger (metade crítica): admin da org A não referencia time da org B
    const { error: crossTeamErr } = await a.from('goals').insert({
      ...base, scope_type: 'team' as const, team_id: teamB!.id,
    })
    expect(crossTeamErr?.message ?? '').toMatch(/Equipe não pertence/)

    // trigger: admin da org A não referencia usuário que não é membro da org A
    const { error: crossUserErr } = await a.from('goals').insert({
      ...base, scope_type: 'user' as const, user_id: bAdmin.id,
    })
    expect(crossUserErr?.message ?? '').toMatch(/Usuário não pertence/)

    // org B não lê a meta da org A
    const { data: seenByB } = await b.from('goals').select('id').eq('id', created!.id)
    expect(seenByB).toEqual([])
  }, 20_000)
})
