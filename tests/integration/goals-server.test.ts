// tests/integration/goals-server.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import {
  listGoalsForViewerWithClient,
  computeGoalProgressWithClient,
  resolveTeamMemberIdsForGoals,
  type GoalRow,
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

async function addMember(
  orgId: string,
  email: string,
  role: Database['public']['Enums']['membership_role'],
) {
  const user = await createConfirmedUser(email)
  const { error } = await admin
    .from('memberships')
    .insert({ organization_id: orgId, user_id: user.id, role })
  if (error) throw error
  return { client: await signIn(email), userId: user.id }
}

describe('src/server/goals — listagem por papel + progresso', () => {
  it('gestor vê todas as metas; vendedor não vê meta user de outra pessoa; progresso respeita escopo/período/ritmo', async () => {
    const suffix = Date.now()

    // Org criada por um admin, rebaixado a gestor (o trigger de autorização aceita admin|gestor).
    const gestorEmail = `goals-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const org = await createOrganizationWithClient(gestorClient, 'Goals Org')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', org.id)
      .eq('user_id', gestorUser.id)
    await admin.from('profiles').update({ full_name: 'Gestora Geral' }).eq('id', gestorUser.id)

    const { client: vendedorClient, userId: vendedorId } = await addMember(
      org.id,
      `goals-vendedor-${suffix}@teste.local`,
      'vendedor',
    )
    await admin.from('profiles').update({ full_name: 'Vendedor Um' }).eq('id', vendedorId)

    // Equipe contendo apenas o vendedor.
    const { data: team, error: teamError } = await gestorClient
      .from('teams')
      .insert({ organization_id: org.id, name: 'Time Alfa' })
      .select('id')
      .single()
    if (teamError) throw teamError
    const { error: tmError } = await gestorClient
      .from('team_members')
      .insert({ team_id: team!.id, user_id: vendedorId })
    if (tmError) throw tmError

    const periodStart = '2026-09-01'
    const periodEnd = '2026-09-30'
    const now = new Date(2026, 8, 15, 12, 0, 0) // meio do período, horário local

    // 4 metas: org / team / user(vendedor) / user(gestor — "outra pessoa" na visão do vendedor).
    const baseGoal = { organization_id: org.id, period_start: periodStart, period_end: periodEnd }
    const { error: goalsError } = await gestorClient.from('goals').insert([
      { ...baseGoal, metric: 'revenue_won', target_value: 2000, scope_type: 'organization' },
      { ...baseGoal, metric: 'deals_won', target_value: 5, scope_type: 'team', team_id: team!.id },
      { ...baseGoal, metric: 'revenue_won', target_value: 2000, scope_type: 'user', user_id: vendedorId },
      { ...baseGoal, metric: 'revenue_won', target_value: 9000, scope_type: 'user', user_id: gestorUser.id },
    ])
    if (goalsError) throw goalsError

    // Pipeline com etapa "won" + negócios ganhos.
    const { data: pipeline } = await gestorClient
      .from('pipelines')
      .insert({ organization_id: org.id, name: 'Pipeline Metas' })
      .select('id')
      .single()
    const { data: wonStage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Ganho', position: 0, stage_type: 'won' })
      .select('id')
      .single()
    const { data: openStage } = await gestorClient
      .from('pipeline_stages')
      .insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 1, stage_type: 'open' })
      .select('id')
      .single()
    const { data: contact } = await gestorClient
      .from('contacts')
      .insert({ organization_id: org.id, name: 'Contato Metas' })
      .select('id')
      .single()

    const deal = async (
      owner: string,
      value: number,
      stageId: string,
      closedAt: Date | null,
      title: string,
    ) => {
      const { error } = await gestorClient.from('deals').insert({
        organization_id: org.id,
        pipeline_id: pipeline!.id,
        stage_id: stageId,
        title,
        contact_id: contact!.id,
        owner_id: owner,
        value,
        closed_at: closedAt ? closedAt.toISOString() : null,
      })
      if (error) throw error
    }

    // Dentro do período:
    await deal(vendedorId, 1000, wonStage!.id, new Date(2026, 8, 10, 10, 0, 0), 'Ganho vendedor')
    await deal(gestorUser.id, 500, wonStage!.id, new Date(2026, 8, 12, 10, 0, 0), 'Ganho gestor')
    // Fora do período (agosto) — não deve contar:
    await deal(vendedorId, 999, wonStage!.id, new Date(2026, 7, 15, 10, 0, 0), 'Ganho fora do período')
    // Etapa aberta — não é "won":
    await deal(vendedorId, 777, openStage!.id, null, 'Aberto')

    // --- listagem por papel ---
    const gestorGoals = await listGoalsForViewerWithClient(gestorClient, {
      organizationId: org.id,
      viewerId: gestorUser.id,
      role: 'gestor',
    })
    expect(gestorGoals).toHaveLength(4)

    const vendedorGoals = await listGoalsForViewerWithClient(vendedorClient, {
      organizationId: org.id,
      viewerId: vendedorId,
      role: 'vendedor',
    })
    expect(vendedorGoals).toHaveLength(3)
    expect(
      vendedorGoals.some((g) => g.scopeType === 'user' && g.userId === gestorUser.id),
    ).toBe(false)
    expect(vendedorGoals.some((g) => g.scopeType === 'organization')).toBe(true)
    expect(
      vendedorGoals.some((g) => g.scopeType === 'team' && g.teamId === team!.id),
    ).toBe(true)

    const teamGoalForGestor = gestorGoals.find((g) => g.scopeType === 'team')!
    expect(teamGoalForGestor.teamName).toBe('Time Alfa')
    const userGoalVendedor = gestorGoals.find(
      (g) => g.scopeType === 'user' && g.userId === vendedorId,
    )!
    expect(userGoalVendedor.userName).toBe('Vendedor Um')

    // --- progresso: meta de organização (revenue_won) ---
    const orgGoal = gestorGoals.find((g) => g.scopeType === 'organization')!
    const orgProgress = await computeGoalProgressWithClient(gestorClient, orgGoal, now)
    expect(orgProgress.current).toBe(1500) // 1000 + 500; fora do período e etapa aberta excluídos
    expect(orgProgress.target).toBe(2000)
    expect(orgProgress.pct).toBe(75) // conversionRate(1500, 2000)
    // meio do período: pace ~ target * ~0.483
    expect(orgProgress.pace).toBeGreaterThan(850)
    expect(orgProgress.pace).toBeLessThan(1050)
    expect(orgProgress.onTrack).toBe(true) // 1500 >= ~966

    // --- série acumulada bucketizada ---
    expect(Array.isArray(orgProgress.series)).toBe(true)
    expect(orgProgress.series.length).toBeGreaterThan(0)
    const lastPoint = orgProgress.series[orgProgress.series.length - 1]
    expect(Math.abs(lastPoint.value - orgProgress.current)).toBeLessThan(1) // acumulado final ≈ current
    // monotônica não-decrescente
    for (let i = 1; i < orgProgress.series.length; i++) {
      expect(orgProgress.series[i].value).toBeGreaterThanOrEqual(orgProgress.series[i - 1].value)
    }

    // --- progresso: meta de escopo user só conta o dono ---
    const userProgress = await computeGoalProgressWithClient(gestorClient, userGoalVendedor, now)
    expect(userProgress.current).toBe(1000) // só o negócio do vendedor

    // --- progresso: meta de equipe (deals_won) conta membros da equipe ---
    const teamProgress = await computeGoalProgressWithClient(gestorClient, teamGoalForGestor, now)
    expect(teamProgress.current).toBe(1) // 1 negócio ganho do vendedor no período

    // sanidade de tipo
    const sample: GoalRow = orgGoal
    expect(sample.metric).toBe('revenue_won')
  }, 30_000)

  it('resolveTeamMemberIdsForGoals resolve membros de times distintos em uma única chamada, ignora metas de outro escopo', async () => {
    const suffix = Date.now()

    const gestorEmail = `goals-batch-gestor-${suffix}@teste.local`
    const gestorUser = await createConfirmedUser(gestorEmail)
    const gestorClient = await signIn(gestorEmail)
    const org = await createOrganizationWithClient(gestorClient, 'Goals Batch Org')
    await admin
      .from('memberships')
      .update({ role: 'gestor' })
      .eq('organization_id', org.id)
      .eq('user_id', gestorUser.id)

    const { userId: memberA } = await addMember(org.id, `batch-a-${suffix}@teste.local`, 'vendedor')
    const { userId: memberB } = await addMember(org.id, `batch-b-${suffix}@teste.local`, 'vendedor')

    const { data: team, error: teamError } = await gestorClient
      .from('teams')
      .insert({ organization_id: org.id, name: 'Time Batch' })
      .select('id')
      .single()
    if (teamError) throw teamError
    const { error: tmError } = await gestorClient
      .from('team_members')
      .insert([
        { team_id: team!.id, user_id: memberA },
        { team_id: team!.id, user_id: memberB },
      ])
    if (tmError) throw tmError

    const baseGoal = {
      organization_id: org.id,
      period_start: '2026-09-01',
      period_end: '2026-09-30',
      metric: 'deals_won' as const,
      target_value: 5,
    }
    const { error: goalsError } = await gestorClient.from('goals').insert([
      { ...baseGoal, scope_type: 'team', team_id: team!.id },
      { ...baseGoal, scope_type: 'team', team_id: team!.id }, // 2ª meta, MESMO time
      { ...baseGoal, scope_type: 'user', user_id: memberA }, // escopo diferente, deve ser ignorada
    ])
    if (goalsError) throw goalsError

    const goals = await listGoalsForViewerWithClient(gestorClient, {
      organizationId: org.id,
      viewerId: gestorUser.id,
      role: 'gestor',
    })

    const map = await resolveTeamMemberIdsForGoals(gestorClient, goals)
    expect(map.size).toBe(1) // só 1 time distinto entre as metas de escopo 'team'
    expect(map.get(team!.id)?.sort()).toEqual([memberA, memberB].sort())

    // computeGoalProgressWithClient aceita o mapa pré-carregado e dá o mesmo resultado
    // de antes (sem o mapa, resolvendo sob demanda).
    const teamGoal = goals.find((g) => g.scopeType === 'team')!
    const withMap = await computeGoalProgressWithClient(gestorClient, teamGoal, new Date(), map)
    const withoutMap = await computeGoalProgressWithClient(gestorClient, teamGoal)
    expect(withMap.current).toBe(withoutMap.current)
  }, 30_000)
})
