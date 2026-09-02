// tests/integration/goals-actions.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import {
  createGoalWithClient,
  updateGoalWithClient,
  deleteGoalWithClient,
  type GoalInput,
} from '@/server/goals'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'senha-teste-123',
    email_confirm: true,
  })
  if (error) throw error
  return data.user!
}

async function signIn(email: string) {
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password: 'senha-teste-123' })
  if (error) throw error
  return client
}

describe('src/server/goals — write functions (create/update/delete)', () => {
  it('valida shape antes do banco, bloqueia vendedor via trigger, e gestor cria/edita/exclui', async () => {
    const s = Date.now()

    // Org criada por um admin, mantido como admin (o trigger aceita admin|gestor).
    const gestorEmail = `goals-w-gestor-${s}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const org = await createOrganizationWithClient(gestorClient, 'Goals Write Org')

    const vendUser = await createConfirmedUser(`goals-w-vend-${s}@teste.local`)
    await admin
      .from('memberships')
      .insert({ organization_id: org.id, user_id: vendUser.id, role: 'vendedor' })
    const vendedorClient = await signIn(`goals-w-vend-${s}@teste.local`)

    const base: GoalInput = {
      organizationId: org.id,
      metric: 'revenue_won',
      targetValue: 10000,
      periodStart: '2026-09-01',
      periodEnd: '2026-09-30',
      scopeType: 'organization',
    }

    // --- validação de shape: ANTES de tocar o banco ---
    await expect(
      createGoalWithClient(gestorClient, { ...base, periodEnd: '2026-08-01' }, gestorUser.id),
    ).rejects.toThrow('A data final do período não pode ser anterior à data inicial.')

    await expect(
      createGoalWithClient(gestorClient, { ...base, targetValue: 0 }, gestorUser.id),
    ).rejects.toThrow('O valor da meta precisa ser maior que zero.')

    await expect(
      createGoalWithClient(
        gestorClient,
        { ...base, scopeType: 'user', userId: null },
        gestorUser.id,
      ),
    ).rejects.toThrow('Meta de usuário precisa de um usuário e nenhuma equipe.')

    await expect(
      createGoalWithClient(
        gestorClient,
        { ...base, scopeType: 'organization', teamId: 'x' },
        gestorUser.id,
      ),
    ).rejects.toThrow('Meta de organização não pode ter equipe nem usuário.')

    // --- vendedor é barrado pelo trigger ---
    await expect(
      createGoalWithClient(vendedorClient, base, vendUser.id),
    ).rejects.toThrow(/administradores e gestores/)

    // --- gestor cria ---
    const created = await createGoalWithClient(gestorClient, base, gestorUser.id)
    expect(created.id).toBeTruthy()

    const { data: afterCreate } = await admin
      .from('goals')
      .select('target_value, created_by, scope_type')
      .eq('id', created.id)
      .single()
    expect(Number(afterCreate!.target_value)).toBe(10000)
    expect(afterCreate!.created_by).toBe(gestorUser.id)

    // --- update muda target_value ---
    await updateGoalWithClient(gestorClient, created.id, { targetValue: 25000 })
    const { data: afterUpdate } = await admin
      .from('goals')
      .select('target_value')
      .eq('id', created.id)
      .single()
    expect(Number(afterUpdate!.target_value)).toBe(25000)

    // --- update re-valida shape quando scopeType vem no payload ---
    await expect(
      updateGoalWithClient(gestorClient, created.id, { scopeType: 'team', teamId: null }),
    ).rejects.toThrow('Meta de equipe precisa de uma equipe e nenhum usuário.')

    // --- delete remove ---
    await deleteGoalWithClient(gestorClient, created.id)
    const { data: afterDelete } = await admin.from('goals').select('id').eq('id', created.id)
    expect(afterDelete).toEqual([])

    // --- delete de meta inexistente ---
    await expect(
      deleteGoalWithClient(gestorClient, '00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow('Meta não encontrada.')
  }, 30_000)
})
