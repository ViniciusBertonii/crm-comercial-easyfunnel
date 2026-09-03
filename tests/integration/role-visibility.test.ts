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

describe('role_visibility_settings — RLS da própria tabela', () => {
  it('qualquer membro lê, só admin escreve, admin nunca tem linha própria', async () => {
    const s = Date.now()
    await createConfirmedUser(`rv-admin-${s}@teste.local`)
    const adminClient = await signIn(`rv-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(adminClient, 'RV Org')

    const gestorUser = await createConfirmedUser(`rv-gestor-${s}@teste.local`)
    const gestorClient = await signIn(`rv-gestor-${s}@teste.local`)
    await admin.from('memberships').insert({ organization_id: org.id, user_id: gestorUser.id, role: 'gestor' })

    const { error: gestorInsertErr } = await gestorClient
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })
    expect(gestorInsertErr).not.toBeNull()

    const { error: adminInsertErr } = await adminClient
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })
    expect(adminInsertErr).toBeNull()

    const { data: gestorRead } = await gestorClient
      .from('role_visibility_settings')
      .select('role, scope')
      .eq('organization_id', org.id)
    expect(gestorRead).toEqual([{ role: 'vendedor', scope: 'own' }])

    const { error: adminRoleRowErr } = await adminClient
      .from('role_visibility_settings')
      .insert({ organization_id: org.id, role: 'admin', scope: 'own' })
    expect(adminRoleRowErr).not.toBeNull() // check (role <> 'admin')
  }, 15_000)
})

describe('record_visible_to_current_user — visibilidade de registros por escopo de papel', () => {
  it('own esconde de quem não é dono; team libera pra quem compartilha equipe; admin sempre vê; sem dono é visível só dentro da org', async () => {
    const s = Date.now()
    await createConfirmedUser(`viz-admin-${s}@teste.local`)
    const adminClient = await signIn(`viz-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(adminClient, 'Viz Org')

    const vendA = await createConfirmedUser(`viz-venda-${s}@teste.local`)
    const vendB = await createConfirmedUser(`viz-vendb-${s}@teste.local`)
    const vendC = await createConfirmedUser(`viz-vendc-${s}@teste.local`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendA.id, role: 'vendedor' },
      { organization_id: org.id, user_id: vendB.id, role: 'vendedor' },
      { organization_id: org.id, user_id: vendC.id, role: 'vendedor' },
    ])
    const clientA = await signIn(`viz-venda-${s}@teste.local`)
    const clientB = await signIn(`viz-vendb-${s}@teste.local`)
    const clientC = await signIn(`viz-vendc-${s}@teste.local`)

    await adminClient.from('role_visibility_settings').insert({ organization_id: org.id, role: 'vendedor', scope: 'own' })

    const { data: company } = await adminClient.from('companies').insert({ organization_id: org.id, name: 'Acme' }).select().single()
    const { data: pipeline } = await adminClient.from('pipelines').insert({ organization_id: org.id, name: 'P' }).select().single()
    const { data: stage } = await adminClient
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 1, stage_type: 'open' }).select().single()

    const { data: dealA } = await admin
      .from('deals').insert({ organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, company_id: company!.id, title: 'Deal A', owner_id: vendA.id }).select().single()
    const { data: dealB } = await admin
      .from('deals').insert({ organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, company_id: company!.id, title: 'Deal B', owner_id: vendB.id }).select().single()
    const { data: dealOrphan } = await admin
      .from('deals').insert({ organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, company_id: company!.id, title: 'Deal sem dono', owner_id: null }).select().single()

    // scope='own': A não vê o deal de B, mas vê o próprio e o sem dono
    const { data: aVisibleOwn } = await clientA.from('deals').select('id')
    expect((aVisibleOwn ?? []).map((d) => d.id).sort()).toEqual([dealA!.id, dealOrphan!.id].sort())

    // admin sempre vê tudo, mesmo sem nunca ter linha própria em role_visibility_settings
    const { data: adminVisible } = await adminClient.from('deals').select('id')
    expect((adminVisible ?? []).map((d) => d.id).sort()).toEqual([dealA!.id, dealB!.id, dealOrphan!.id].sort())

    // scope='team': A e B na mesma equipe passam a se ver; C fora da equipe continua sem ver os dois
    await adminClient.from('role_visibility_settings').update({ scope: 'team' }).eq('organization_id', org.id).eq('role', 'vendedor')
    const { data: team } = await adminClient.from('teams').insert({ organization_id: org.id, name: 'Time 1' }).select().single()
    await adminClient.from('team_members').insert([
      { team_id: team!.id, user_id: vendA.id },
      { team_id: team!.id, user_id: vendB.id },
    ])

    const { data: aVisibleTeam } = await clientA.from('deals').select('id')
    expect((aVisibleTeam ?? []).map((d) => d.id).sort()).toEqual([dealA!.id, dealB!.id, dealOrphan!.id].sort())
    const { data: bVisibleTeam } = await clientB.from('deals').select('id')
    expect((bVisibleTeam ?? []).map((d) => d.id).sort()).toEqual([dealA!.id, dealB!.id, dealOrphan!.id].sort())
    const { data: cVisibleTeam } = await clientC.from('deals').select('id')
    expect((cVisibleTeam ?? []).map((d) => d.id).sort()).toEqual([dealOrphan!.id])

    // a mesma função também está ligada em `tasks` (checagem mínima, não repete o cenário inteiro)
    const { data: taskA } = await admin.from('tasks').insert({ organization_id: org.id, title: 'Tarefa A', owner_id: vendA.id }).select().single()
    const { data: taskB } = await admin.from('tasks').insert({ organization_id: org.id, title: 'Tarefa B', owner_id: vendB.id }).select().single()
    const { data: cTasksVisible } = await clientC.from('tasks').select('id')
    expect(cTasksVisible ?? []).toEqual([])
    const { data: aTasksVisible } = await clientA.from('tasks').select('id')
    expect((aTasksVisible ?? []).map((t) => t.id).sort()).toEqual([taskA!.id, taskB!.id].sort())

    // organização diferente: mesmo com scope='all' lá, não vaza o deal sem dono da Viz Org
    await createConfirmedUser(`viz-other-${s}@teste.local`)
    const otherAdminClient = await signIn(`viz-other-${s}@teste.local`)
    await createOrganizationWithClient(otherAdminClient, 'Outra Org')
    const { data: otherVisible } = await otherAdminClient.from('deals').select('id').eq('id', dealOrphan!.id)
    expect(otherVisible).toEqual([])
  }, 25_000)
})

describe('record_visible_to_current_user — escopo team não vaza entre organizações', () => {
  it('time compartilhado só na organização B não libera visibilidade na organização A', async () => {
    const s = Date.now()

    await createConfirmedUser(`cross-admin-a-${s}@teste.local`)
    const adminAClient = await signIn(`cross-admin-a-${s}@teste.local`)
    const orgA = await createOrganizationWithClient(adminAClient, 'Cross Org A')

    await createConfirmedUser(`cross-admin-b-${s}@teste.local`)
    const adminBClient = await signIn(`cross-admin-b-${s}@teste.local`)
    const orgB = await createOrganizationWithClient(adminBClient, 'Cross Org B')

    const userU = await createConfirmedUser(`cross-u-${s}@teste.local`)
    const userX = await createConfirmedUser(`cross-x-${s}@teste.local`)
    const clientU = await signIn(`cross-u-${s}@teste.local`)

    // U e X são membros das duas organizações
    await admin.from('memberships').insert([
      { organization_id: orgA.id, user_id: userU.id, role: 'vendedor' },
      { organization_id: orgA.id, user_id: userX.id, role: 'vendedor' },
      { organization_id: orgB.id, user_id: userU.id, role: 'vendedor' },
      { organization_id: orgB.id, user_id: userX.id, role: 'vendedor' },
    ])

    // scope='team' pro papel vendedor na org A — mas nenhum time é criado na org A
    await adminAClient.from('role_visibility_settings').insert({ organization_id: orgA.id, role: 'vendedor', scope: 'team' })

    // U e X só compartilham time na org B
    const { data: teamB } = await adminBClient.from('teams').insert({ organization_id: orgB.id, name: 'Time B' }).select().single()
    await adminBClient.from('team_members').insert([
      { team_id: teamB!.id, user_id: userU.id },
      { team_id: teamB!.id, user_id: userX.id },
    ])

    const { data: companyA } = await adminAClient.from('companies').insert({ organization_id: orgA.id, name: 'Acme A' }).select().single()
    const { data: pipelineA } = await adminAClient.from('pipelines').insert({ organization_id: orgA.id, name: 'PA' }).select().single()
    const { data: stageA } = await adminAClient
      .from('pipeline_stages').insert({ pipeline_id: pipelineA!.id, name: 'Aberto', position: 1, stage_type: 'open' }).select().single()

    const { data: dealX } = await admin
      .from('deals')
      .insert({ organization_id: orgA.id, pipeline_id: pipelineA!.id, stage_id: stageA!.id, company_id: companyA!.id, title: 'Deal X (org A)', owner_id: userX.id })
      .select()
      .single()

    // U não deve ver o deal de X na org A: o time que compartilham pertence à org B, não à org A
    const { data: uVisibleInOrgA } = await clientU.from('deals').select('id').eq('id', dealX!.id)
    expect(uVisibleInOrgA).toEqual([])
  }, 20_000)
})

describe('deals_update_org — WITH CHECK não reusa mais o USING de visibilidade para escrita', () => {
  it('vendedor com scope=own consegue reatribuir owner_id do próprio deal para um colega que continua visível (scope=team)', async () => {
    const s = Date.now()
    await createConfirmedUser(`chk-admin-${s}@teste.local`)
    const adminClient = await signIn(`chk-admin-${s}@teste.local`)
    const org = await createOrganizationWithClient(adminClient, 'Check Org')

    const vendA = await createConfirmedUser(`chk-venda-${s}@teste.local`)
    const vendB = await createConfirmedUser(`chk-vendb-${s}@teste.local`)
    await admin.from('memberships').insert([
      { organization_id: org.id, user_id: vendA.id, role: 'vendedor' },
      { organization_id: org.id, user_id: vendB.id, role: 'vendedor' },
    ])
    const clientA = await signIn(`chk-venda-${s}@teste.local`)

    // scope='team', com A e B na mesma equipe: a linha permanece visível para A depois da
    // reatribuição, isolando o comportamento do WITH CHECK da checagem (separada, do PostgREST)
    // de que a representação pós-UPDATE precisa passar pela policy de SELECT.
    await adminClient.from('role_visibility_settings').insert({ organization_id: org.id, role: 'vendedor', scope: 'team' })
    const { data: team } = await adminClient.from('teams').insert({ organization_id: org.id, name: 'Time 1' }).select().single()
    await adminClient.from('team_members').insert([
      { team_id: team!.id, user_id: vendA.id },
      { team_id: team!.id, user_id: vendB.id },
    ])

    const { data: company } = await adminClient.from('companies').insert({ organization_id: org.id, name: 'Acme' }).select().single()
    const { data: pipeline } = await adminClient.from('pipelines').insert({ organization_id: org.id, name: 'P' }).select().single()
    const { data: stage } = await adminClient
      .from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 1, stage_type: 'open' }).select().single()

    const { data: dealA } = await admin
      .from('deals')
      .insert({ organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, company_id: company!.id, title: 'Deal A', owner_id: vendA.id })
      .select()
      .single()

    const { error: reassignErr } = await clientA
      .from('deals')
      .update({ owner_id: vendB.id })
      .eq('id', dealA!.id)
    expect(reassignErr).toBeNull()

    const { data: reassigned } = await adminClient.from('deals').select('owner_id').eq('id', dealA!.id).single()
    expect(reassigned?.owner_id).toBe(vendB.id)
  }, 15_000)
})
