import { describe, it, expect, beforeAll } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import { applyFilterToQuery, type FilterState } from '@/lib/filter-state'

// Verificação empírica: o combinador 'or' de applyFilterToQuery monta uma expressão
// PostgREST via interpolação de string (`campo.operador.valor`, unidas por vírgula).
// PostgREST trata `,`, `.`, `(`, `)`, `:` como caracteres estruturais dentro dessa
// expressão — o mesmo tipo de bug já encontrado e corrigido na Task 10
// (src/server/duplicates.ts). Este teste usa um valor real e plausível para este CRM
// (nome de empresa com vírgula e parênteses) contra o Supabase local de verdade, para
// confirmar empiricamente se o código do brief quebra ou não.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const admin = createClient(url, serviceKey)

async function createConfirmedUser(email: string, password: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  return data.user!
}

async function signIn(email: string, password: string) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

describe('applyFilterToQuery — combinador "or" com valores contendo vírgula e parênteses', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string
  const targetName = 'Empresa, Filial (SP)'
  const phoneName = 'Lead com telefone BR'
  const phoneValue = '(11) 98888-7777'

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`or-escape-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`or-escape-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Or Escape Org', org_slug: `or-escape-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id

    await client.from('leads').insert({ organization_id: orgId, name: targetName })
    await client.from('leads').insert({ organization_id: orgId, name: phoneName, phone: phoneValue })
    // Linha de controle: não deve casar com nenhuma das condições dos filtros abaixo.
    await client.from('leads').insert({ organization_id: orgId, name: 'Outra Empresa Qualquer' })
  })

  it('encontra a linha cujo valor contém vírgula OU parênteses', async () => {
    const state: FilterState = {
      combinator: 'or',
      conditions: [
        { field: 'name', operator: 'contains', value: 'Empresa,' },
        { field: 'name', operator: 'contains', value: '(SP)' },
      ],
    }

    const base = client.from('leads').select('id, name').eq('organization_id', orgId)
    const { data, error } = await applyFilterToQuery(base, state)

    expect(error).toBeNull()
    const names = (data ?? []).map((r) => (r as { name: string }).name)
    expect(names).toContain(targetName)
    expect(names).not.toContain('Outra Empresa Qualquer')
  })

  it('encontra a linha por um telefone brasileiro com parênteses, espaço e hífen', async () => {
    // Caso citado explicitamente no risco do brief: "(11) 98888-7777" tem parênteses,
    // espaço e hífen — nenhum é um caractere reservado do PostgREST, mas o parêntese é.
    const state: FilterState = {
      combinator: 'or',
      conditions: [
        { field: 'phone', operator: 'eq', value: phoneValue },
        { field: 'name', operator: 'eq', value: 'não deveria casar com nada' },
      ],
    }

    const base = client.from('leads').select('id, name, phone').eq('organization_id', orgId)
    const { data, error } = await applyFilterToQuery(base, state)

    expect(error).toBeNull()
    const names = (data ?? []).map((r) => (r as { name: string }).name)
    expect(names).toContain(phoneName)
    expect(names).not.toContain('Outra Empresa Qualquer')
  })
})
