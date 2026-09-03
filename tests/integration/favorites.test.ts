import { describe, it, expect } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { createOrganizationWithClient } from '@/server/organizations'
import { listFavoriteEntityIdsWithClient, addFavoriteWithClient, removeFavoriteWithClient } from '@/server/favorites'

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
    const s = Date.now()
    const userA1 = await createConfirmedUser(`fav-a1-${s}@teste.local`)
    const clientA1 = await signIn(`fav-a1-${s}@teste.local`)
    const orgA = await createOrganizationWithClient(clientA1, 'Fav Org A')

    const userA2 = await createConfirmedUser(`fav-a2-${s}@teste.local`)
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
    const clientA2 = await signIn(`fav-a2-${s}@teste.local`)
    await addFavoriteWithClient(clientA2, orgA.id, userA2.id, 'pipeline', 'pipeline-a2')
    expect(await listFavoriteEntityIdsWithClient(clientA2, orgA.id, userA2.id, 'pipeline')).toEqual(['pipeline-a2'])
    expect(await listFavoriteEntityIdsWithClient(clientA1, orgA.id, userA2.id, 'pipeline')).toEqual([])
    const { data: a1ReadsA2Row } = await clientA1.from('favorites').select('id').eq('user_id', userA2.id)
    expect(a1ReadsA2Row ?? []).toEqual([])

    const userB1 = await createConfirmedUser(`fav-b1-${s}@teste.local`)
    const clientB1 = await signIn(`fav-b1-${s}@teste.local`)
    const orgB = await createOrganizationWithClient(clientB1, 'Fav Org B')

    await addFavoriteWithClient(clientA1, orgA.id, userA1.id, 'pipeline', 'pipeline-x')
    const { data: crossOrgRead } = await clientB1.from('favorites').select('id').eq('organization_id', orgA.id)
    expect(crossOrgRead ?? []).toEqual([])
    void userB1
    void orgB
  }, 15_000)
})
