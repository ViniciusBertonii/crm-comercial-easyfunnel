import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { resolveReportFilters } from '@/server/reports/filters'
import { saveRoleVisibilitySettingWithClient } from '@/server/permissions'

import { adminClient, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

/**
 * Os relatórios derivam o escopo de `role_visibility_settings` (§39), não de uma lista de papéis
 * fixa no código. Antes existiam DOIS sistemas de visibilidade que discordavam nas duas direções:
 * um gestor restrito a 'own' via 5 de 14 negócios mas o relatório rotulava "organização toda";
 * e um vendedor numa organização sem configuração (padrão 'all' na RLS) enxergava todos os
 * negócios nas listas, mas só os próprios nos relatórios.
 */
describe('resolveReportFilters — escopo derivado de role_visibility_settings', () => {
  it('gestor com scope "own" não é org-wide e fica restrito aos próprios dados', async () => {
    const gestor = await takeIdentity()
    const org = await createOrganizationWithClient(gestor.client, `Vis Own ${Date.now()}`)
    await admin.from('memberships').update({ role: 'gestor' })
      .eq('organization_id', org.id).eq('user_id', gestor.id)
    await saveRoleVisibilitySettingWithClient(admin as never, org.id, 'gestor', 'own')

    const filters = await resolveReportFilters(gestor.client, {}, {
      viewerId: gestor.id, role: 'gestor', organizationId: org.id,
    })

    expect(filters.orgWide).toBe(false)
    expect(filters.ownerIds).toEqual([gestor.id])
  }, 20_000)

  // §39 só ESTREITA o teto por papel, nunca amplia: mesmo com a organização configurada como
  // 'all' (o que a RLS já honra nas listas), o relatório de um vendedor continua pessoal. É
  // decisão de produto do CRM, deliberadamente mais restritiva que a RLS.
  it('vendedor com scope "all" continua restrito aos próprios dados — §39 não amplia o teto do papel', async () => {
    const owner = await takeIdentity()
    const org = await createOrganizationWithClient(owner.client, `Vis All ${Date.now()}`)
    const vendedor = await takeIdentity()
    expect(vendedor.id).not.toBe(owner.id)
    await admin.from('memberships')
      .insert({ organization_id: org.id, user_id: vendedor.id, role: 'vendedor' })
    await saveRoleVisibilitySettingWithClient(admin as never, org.id, 'vendedor', 'all')

    const filters = await resolveReportFilters(vendedor.client, {}, {
      viewerId: vendedor.id, role: 'vendedor', organizationId: org.id,
    })

    expect(filters.orgWide).toBe(false)
    expect(filters.ownerIds).toEqual([vendedor.id])
  }, 20_000)

  it('gestor com scope "team" fica restrito aos companheiros de equipe, incluindo ele mesmo', async () => {
    const gestor = await takeIdentity()
    const colega = await takeIdentity()
    const forasteiro = await takeIdentity()
    expect(new Set([gestor.id, colega.id, forasteiro.id]).size).toBe(3)

    const org = await createOrganizationWithClient(gestor.client, `Vis Team ${Date.now()}`)
    await admin.from('memberships').update({ role: 'gestor' })
      .eq('organization_id', org.id).eq('user_id', gestor.id)
    for (const u of [colega.id, forasteiro.id]) {
      await admin.from('memberships').insert({ organization_id: org.id, user_id: u, role: 'vendedor' })
    }
    const { data: team } = await admin.from('teams')
      .insert({ organization_id: org.id, name: 'Equipe A' }).select('id').single()
    await admin.from('team_members').insert([
      { team_id: team!.id, user_id: gestor.id },
      { team_id: team!.id, user_id: colega.id },
    ])
    await saveRoleVisibilitySettingWithClient(admin as never, org.id, 'gestor', 'team')

    const filters = await resolveReportFilters(gestor.client, {}, {
      viewerId: gestor.id, role: 'gestor', organizationId: org.id,
    })

    expect(filters.orgWide).toBe(false)
    expect(new Set(filters.ownerIds)).toEqual(new Set([gestor.id, colega.id]))
    expect(filters.ownerIds).not.toContain(forasteiro.id)
  }, 20_000)

  it('admin ignora role_visibility_settings e continua org-wide', async () => {
    const adminUser = await takeIdentity()
    const org = await createOrganizationWithClient(adminUser.client, `Vis Admin ${Date.now()}`)
    // Nenhuma configuração pode restringir o admin — a própria função SQL de §39 o isenta.
    await saveRoleVisibilitySettingWithClient(admin as never, org.id, 'gestor', 'own')

    const filters = await resolveReportFilters(adminUser.client, {}, {
      viewerId: adminUser.id, role: 'admin', organizationId: org.id,
    })

    expect(filters.orgWide).toBe(true)
    expect(filters.ownerIds).toBeNull()
  }, 20_000)
})
