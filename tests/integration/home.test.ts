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
    await adminClient.from('deals').insert({
      organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, title: 'Negócio do admin',
      contact_id: contact!.id, owner_id: adminId, expected_close_date: today,
    })
    await adminClient.from('deals').insert({
      organization_id: org.id, pipeline_id: pipeline!.id, stage_id: stage!.id, title: 'Negócio do vendedor',
      contact_id: contact!.id, owner_id: vendedorId, expected_close_date: today,
    })

    await adminClient.from('leads').insert({ organization_id: org.id, name: 'Lead do admin', owner_id: adminId })
    await adminClient.from('leads').insert({ organization_id: org.id, name: 'Lead do vendedor', owner_id: vendedorId })

    const adminData = await getHomeDataWithClient(adminClient, org.id, adminId, 'admin')
    expect(adminData.dealsNeedingAttention.map((d) => d.title).sort()).toEqual(['Negócio do admin', 'Negócio do vendedor'])
    expect(adminData.recentLeads.map((l) => l.name).sort()).toEqual(['Lead do admin', 'Lead do vendedor'])

    const vendedorData = await getHomeDataWithClient(vendedorClient, org.id, vendedorId, 'vendedor')
    expect(vendedorData.dealsNeedingAttention.map((d) => d.title)).toEqual(['Negócio do vendedor'])
    expect(vendedorData.recentLeads.map((l) => l.name)).toEqual(['Lead do vendedor'])
  })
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
