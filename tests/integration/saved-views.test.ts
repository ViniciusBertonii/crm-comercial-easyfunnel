import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'

import { adminClient, createConfirmedUser, signIn } from '../helpers/supabase'
const admin = adminClient()

describe('saved_views: pessoais e isoladas por organização', () => {
  let clientA1: ReturnType<typeof createClient>
  let clientA2: ReturnType<typeof createClient>
  let orgAId: string
  let viewId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`view-a1-${suffix}@teste.local`, 'senha-teste-123')
    await createConfirmedUser(`view-a2-${suffix}@teste.local`, 'senha-teste-123')
    clientA1 = await signIn(`view-a1-${suffix}@teste.local`, 'senha-teste-123')
    clientA2 = await signIn(`view-a2-${suffix}@teste.local`, 'senha-teste-123')

    const { data: orgA, error: errA } = await clientA1.rpc('create_organization', {
      org_name: 'View Org', org_slug: `view-org-${suffix}`,
    })
    if (errA) throw errA
    orgAId = (orgA as { id: string }).id

    // clientA2 entra na mesma organização como segundo membro, via convite direto de teste
    // (mesma técnica usada pelos testes de invitations da Fase 0: cria membership via admin).
    const { data: userA2 } = await clientA2.auth.getUser()
    await admin.from('memberships').insert({ organization_id: orgAId, user_id: userA2.user!.id, role: 'vendedor' })

    const { data: view, error: errView } = await clientA1
      .from('saved_views')
      .insert({
        organization_id: orgAId, owner_id: (await clientA1.auth.getUser()).data.user!.id,
        entity_type: 'lead', name: 'Meus leads quentes',
        filters: { combinator: 'and', conditions: [{ field: 'temperature', operator: 'eq', value: 'quente' }] },
        columns: { visible: ['name', 'phone', 'owner_id'], order: ['name', 'phone', 'owner_id'], widths: {} },
        sort: { field: 'created_at', direction: 'desc' },
      })
      .select()
      .single()
    if (errView) throw errView
    viewId = view.id
  })

  it('o dono vê a própria view', async () => {
    const { data } = await clientA1.from('saved_views').select('*').eq('id', viewId)
    expect(data).toHaveLength(1)
  })

  it('outro membro da MESMA organização não vê a view pessoal do colega', async () => {
    const { data } = await clientA2.from('saved_views').select('*').eq('id', viewId)
    expect(data).toEqual([])
  })

  it('outro membro da mesma organização não consegue excluir a view pessoal do colega', async () => {
    await clientA2.from('saved_views').delete().eq('id', viewId)
    const { data } = await clientA1.from('saved_views').select('*').eq('id', viewId)
    expect(data).toHaveLength(1)
  })
})
