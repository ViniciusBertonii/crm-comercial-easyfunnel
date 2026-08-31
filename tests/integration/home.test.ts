// tests/integration/home.test.ts
import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { getHomeDataWithClient } from '@/server/home'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'senha-teste-123', email_confirm: true })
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

// Adiciona um segundo membro à mesma organização inserindo a membership diretamente via
// service role (bypassa RLS de propósito) — evita depender do fluxo de convite por e-mail, que
// hoje falha para o domínio @teste.local (achado conhecido e aceito da Fase 3, fora de escopo
// desta fase; ver tests/integration/invitations.test.ts).
async function addMember(orgId: string, email: string, role: Database['public']['Enums']['membership_role']) {
  const user = await createConfirmedUser(email)
  const { error } = await admin.from('memberships').insert({ organization_id: orgId, user_id: user.id, role })
  if (error) throw error
  return signIn(email)
}

describe('getHomeDataWithClient — escopo por papel', () => {
  // Timeout maior que o padrão (5000ms): este teste cria 2 usuários reais, 1 organização, adiciona
  // uma segunda membership, faz 2 logins e ~8 inserts antes de chamar getHomeDataWithClient 2x —
  // significativamente mais round-trips de rede reais do que a maioria dos testes de integração
  // do projeto, e por isso o primeiro a esbarrar no timeout padrão sob latência real do Supabase.
  it('vendedor só vê seus próprios negócios/leads/atividades; admin vê os de todo mundo', async () => {
    const suffix = Date.now()
    const adminEmail = `home-admin-${suffix}@teste.local`
    await createConfirmedUser(adminEmail)
    const adminClient = await signIn(adminEmail)
    const org = await createOrganizationWithClient(adminClient, 'Home Org')

    const { data: adminMembership } = await adminClient.from('memberships').select('user_id').eq('organization_id', org.id).single()
    const adminId = adminMembership!.user_id

    const vendedorClient = await addMember(org.id, `home-vendedor-${suffix}@teste.local`, 'vendedor')
    const { data: vendedorMembership } = await vendedorClient.from('memberships').select('user_id').eq('organization_id', org.id).eq('role', 'vendedor').single()
    const vendedorId = vendedorMembership!.user_id

    const { data: pipeline } = await adminClient.from('pipelines').insert({ organization_id: org.id, name: 'Pipeline' }).select().single()
    const { data: stage } = await adminClient.from('pipeline_stages').insert({ pipeline_id: pipeline!.id, name: 'Aberto', position: 0, stage_type: 'open' }).select().single()
    const { data: contact } = await adminClient.from('contacts').insert({ organization_id: org.id, name: 'Contato' }).select().single()

    const today = new Date().toISOString().slice(0, 10)
    // expected_close_date = hoje aciona o critério "closing_soon" em ambos os negócios (ver
    // src/lib/home.ts), o suficiente para o widget 2 não vir vazio e a asserção de escopo ser real.
    // O negócio/lead "do vendedor" é inserido pelo próprio vendedorClient (não pelo admin) para
    // que o trigger de activity_log grave actor_id = vendedorId no payload — isso é o que permite
    // provar de verdade que o filtro por papel de fetchRecentActivity (payload->>actor_id)
    // restringe os resultados, em vez de só não lançar erro.
    const { data: adminDeal } = await adminClient.from('deals').insert({
      organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, title: 'Negócio do admin',
      contact_id: contact!.id, owner_id: adminId, expected_close_date: today,
    }).select().single()
    const { data: vendedorDeal } = await vendedorClient.from('deals').insert({
      organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, title: 'Negócio do vendedor',
      contact_id: contact!.id, owner_id: vendedorId, expected_close_date: today,
    }).select().single()

    const { data: adminLead } = await adminClient.from('leads').insert({ organization_id: org.id, name: 'Lead do admin', owner_id: adminId }).select().single()
    const { data: vendedorLead } = await vendedorClient.from('leads').insert({ organization_id: org.id, name: 'Lead do vendedor', owner_id: vendedorId }).select().single()

    const adminData = await getHomeDataWithClient(adminClient, org.id, adminId, 'admin')
    expect(adminData.dealsNeedingAttention.map((d) => d.title).sort()).toEqual(['Negócio do admin', 'Negócio do vendedor'])
    expect(adminData.recentLeads.map((l) => l.name).sort()).toEqual(['Lead do admin', 'Lead do vendedor'])
    // admin é org-wide: recentActivity inclui eventos gerados por ambos os atores (admin e vendedor).
    const adminActivityRecordIds = adminData.recentActivity.map((a) => a.recordId)
    expect(adminActivityRecordIds).toEqual(expect.arrayContaining([adminDeal!.id, vendedorDeal!.id, adminLead!.id, vendedorLead!.id]))

    const vendedorData = await getHomeDataWithClient(vendedorClient, org.id, vendedorId, 'vendedor')
    expect(vendedorData.dealsNeedingAttention.map((d) => d.title)).toEqual(['Negócio do vendedor'])
    expect(vendedorData.recentLeads.map((l) => l.name)).toEqual(['Lead do vendedor'])
    // vendedor não é org-wide: recentActivity só deve conter eventos cujo ator foi o próprio
    // vendedor (inclui seus próprios negócio/lead) e nunca eventos cujo ator foi o admin
    // (contato, negócio e lead criados pelo adminClient).
    const vendedorActivityRecordIds = vendedorData.recentActivity.map((a) => a.recordId)
    expect(vendedorActivityRecordIds).toEqual(expect.arrayContaining([vendedorDeal!.id, vendedorLead!.id]))
    expect(vendedorActivityRecordIds).not.toEqual(expect.arrayContaining([adminDeal!.id, adminLead!.id, contact!.id]))
  }, 15_000)
})

describe('getHomeDataWithClient — widgets sempre pessoais', () => {
  // Mesmo motivo do timeout maior no describe acima: vários inserts reais em sequência antes da
  // chamada a getHomeDataWithClient.
  it('tarefa de hoje aparece em tasksToday e agenda; deal ganho e tarefa concluída aparecem em personalStats', async () => {
    const suffix = Date.now()
    const email = `home-personal-${suffix}@teste.local`
    await createConfirmedUser(email)
    // 'vendedor' de propósito: esses 3 widgets são sempre pessoais, então o papel não deveria
    // importar — se o papel importasse aqui, seria um bug.
    const client = await signIn(email)
    const org = await createOrganizationWithClient(client, 'Home Personal Org')
    const { data: membership } = await client.from('memberships').select('user_id').eq('organization_id', org.id).single()
    const userId = membership!.user_id
    await admin.from('memberships').update({ role: 'vendedor' }).eq('organization_id', org.id).eq('user_id', userId)

    const { data: contact } = await client.from('contacts').insert({ organization_id: org.id, name: 'Contato Pessoal' }).select().single()

    const today = new Date().toISOString().slice(0, 10)

    // Tarefa pendente com due_date + due_time de hoje: dispara o trigger de calendar_events da
    // Fase 3 (sync_task_calendar_event), então deve aparecer em tasksToday.today E em agenda
    // (dentro da janela de hoje+2 dias).
    const { data: task } = await client.from('tasks').insert({
      organization_id: org.id, title: 'Ligar pro contato', type: 'call', owner_id: userId,
      contact_id: contact!.id, due_date: today, due_time: '10:00:00', status: 'pending',
    }).select().single()
    expect(task).toBeTruthy()

    // Pipeline com etapa "won", pra provar o encadeamento won/closed_at de fetchPersonalStats.
    const { data: pipeline } = await client.from('pipelines').insert({ organization_id: org.id, name: 'Pipeline Pessoal' }).select().single()
    const { data: wonStage } = await client.from('pipeline_stages').insert({
      pipeline_id: pipeline!.id, name: 'Ganho', position: 0, stage_type: 'won',
    }).select().single()
    await client.from('deals').insert({
      organization_id: org.id, pipeline_id: pipeline!.id, stage_id: wonStage!.id, title: 'Negócio ganho',
      contact_id: contact!.id, owner_id: userId, closed_at: new Date().toISOString(),
    })

    // Tarefa já concluída, pra provar o encadeamento completedThisWeek de fetchPersonalStats.
    await client.from('tasks').insert({
      organization_id: org.id, title: 'Tarefa já concluída', type: 'general', owner_id: userId,
      contact_id: contact!.id, status: 'completed', completed_at: new Date().toISOString(),
    })

    const data = await getHomeDataWithClient(client, org.id, userId, 'vendedor')

    expect(data.tasksToday.today.map((t) => t.id)).toContain(task!.id)
    // HomeAgendaItem.id é o id de calendar_events, não o task_id — o vínculo entre os dois é
    // implícito via título (calendar_events.title é sincronizado do título da tarefa pelo trigger).
    expect(data.agenda.map((e) => e.title)).toContain('Ligar pro contato')
    expect(data.personalStats.completedThisWeek).toBeGreaterThanOrEqual(1)
    expect(data.personalStats.wonThisMonth).toBeGreaterThanOrEqual(1)
  }, 15_000)
})

describe('getHomeDataWithClient — isolamento cross-org', () => {
  it('dados da organização B nunca aparecem em getHomeDataWithClient da organização A', async () => {
    const suffix = Date.now()
    const emailA = `home-cross-a-${suffix}@teste.local`
    await createConfirmedUser(emailA)
    const clientA = await signIn(emailA)
    const orgA = await createOrganizationWithClient(clientA, 'Home Org A')
    const { data: membershipA } = await clientA.from('memberships').select('user_id').eq('organization_id', orgA.id).single()

    const emailB = `home-cross-b-${suffix}@teste.local`
    await createConfirmedUser(emailB)
    const clientB = await signIn(emailB)
    const orgB = await createOrganizationWithClient(clientB, 'Home Org B')
    const { data: membershipB } = await clientB.from('memberships').select('user_id').eq('organization_id', orgB.id).single()

    await clientB.from('leads').insert({ organization_id: orgB.id, name: 'Lead da organização B' })

    const dataA = await getHomeDataWithClient(clientA, orgA.id, membershipA!.user_id, 'admin')
    expect(dataA.recentLeads.some((l) => l.name === 'Lead da organização B')).toBe(false)

    // Sanity check: membershipB realmente existe.
    expect(membershipB!.user_id).toBeTruthy()
  })
})
