import { describe, it, expect } from 'vitest'
import { createOrganizationWithClient } from '@/server/organizations'
import { listFavoriteEntityIdsWithClient, addFavoriteWithClient, removeFavoriteWithClient } from '@/server/favorites'

import { adminClient, takeIdentity } from '../helpers/supabase'
const admin = adminClient()

// A action `toggleFavorite` é um wrapper fino de ActionResult em torno de addFavoriteWithClient/
// removeFavoriteWithClient que chama `@/lib/supabase/server`'s createClient(), a qual depende de
// next/headers `cookies()` — só funciona dentro de um request scope real do Next.js (Server Action/
// Route Handler), não em um teste Vitest chamando a função diretamente (confirmado: "`cookies` was
// called outside a request scope"). Por isso este teste exercita as funções puras WithClient
// (addFavoriteWithClient/removeFavoriteWithClient/listFavoriteEntityIdsWithClient) contra RLS real,
// mesmo padrão já usado em tests/integration/teams-actions.test.ts e no fix de
// tests/integration/permissions-actions.test.ts. Não adicionamos nenhum fallback de service-role em
// favorites.actions.ts para contornar isso — esse anti-padrão foi removido como Critical na Task 2.
describe('favorites — favoritar/desfavoritar, isolado por usuário e organização', () => {
  it('adiciona e remove; cada usuário só vê os próprios favoritos; org B não vê os da org A', async () => {
    const identityA1 = await takeIdentity()
    const identityA2 = await takeIdentity()
    const identityB1 = await takeIdentity()
    expect(identityA1.id).not.toBe(identityA2.id)
    expect(identityA1.id).not.toBe(identityB1.id)
    expect(identityA2.id).not.toBe(identityB1.id)
    const userA1 = identityA1
    const clientA1 = identityA1.client
    const orgA = await createOrganizationWithClient(clientA1, 'Fav Org A')

    const userA2 = identityA2
    await admin.from('memberships').insert({ organization_id: orgA.id, user_id: userA2.id, role: 'vendedor' })

    await addFavoriteWithClient(clientA1, orgA.id, userA1.id, 'report', '/reports/funnel')

    const a1Favorites = await listFavoriteEntityIdsWithClient(clientA1, orgA.id, userA1.id, 'report')
    expect(a1Favorites).toEqual(['/reports/funnel'])

    const a2Favorites = await listFavoriteEntityIdsWithClient(clientA1, orgA.id, userA2.id, 'report')
    expect(a2Favorites).toEqual([])

    // inserir o mesmo favorito duas vezes não deve dar erro (unique + código 23505 ignorado)
    await addFavoriteWithClient(clientA1, orgA.id, userA1.id, 'report', '/reports/funnel')
    expect(await listFavoriteEntityIdsWithClient(clientA1, orgA.id, userA1.id, 'report')).toEqual(['/reports/funnel'])

    await removeFavoriteWithClient(clientA1, orgA.id, userA1.id, 'report', '/reports/funnel')
    expect(await listFavoriteEntityIdsWithClient(clientA1, orgA.id, userA1.id, 'report')).toEqual([])

    // usuário A2, autenticado como ele mesmo, também só vê os próprios favoritos (RLS por user_id, não só por app)
    const clientA2 = identityA2.client
    await addFavoriteWithClient(clientA2, orgA.id, userA2.id, 'pipeline', 'pipeline-a2')
    expect(await listFavoriteEntityIdsWithClient(clientA2, orgA.id, userA2.id, 'pipeline')).toEqual(['pipeline-a2'])
    expect(await listFavoriteEntityIdsWithClient(clientA1, orgA.id, userA2.id, 'pipeline')).toEqual([])
    const { data: a1ReadsA2Row } = await clientA1.from('favorites').select('id').eq('user_id', userA2.id)
    expect(a1ReadsA2Row ?? []).toEqual([])

    const userB1 = identityB1
    const clientB1 = identityB1.client
    const orgB = await createOrganizationWithClient(clientB1, 'Fav Org B')

    await addFavoriteWithClient(clientA1, orgA.id, userA1.id, 'pipeline', 'pipeline-x')
    const { data: crossOrgRead } = await clientB1.from('favorites').select('id').eq('organization_id', orgA.id)
    expect(crossOrgRead ?? []).toEqual([])
    void userB1
    void orgB
  }, 15_000)
})
