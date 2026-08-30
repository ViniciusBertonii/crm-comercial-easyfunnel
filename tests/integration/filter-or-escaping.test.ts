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
    const { data, error } = await applyFilterToQuery(base, state, ['name'])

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
    const { data, error } = await applyFilterToQuery(base, state, ['phone', 'name'])

    expect(error).toBeNull()
    const names = (data ?? []).map((r) => (r as { name: string }).name)
    expect(names).toContain(phoneName)
    expect(names).not.toContain('Outra Empresa Qualquer')
  })
})

// A cobertura acima só exercita `contains`/`eq` contra colunas de texto. O FilterBuilder não
// trava o combinador por tipo de campo — um usuário pode escolher `or` com uma condição
// numérica (`gt`/`lt`) ou de data (`before`/`after`, mapeados para `lt`/`gt`) presente, então
// esse caminho é alcançável de verdade pela UI. `quoteForOrExpression` envolve TODO valor em
// aspas duplas antes de interpolar na expressão do `.or()`, inclusive para colunas
// numéricas/data — o que só é seguro se a PostgREST ainda faz o cast correto de um literal
// entre aspas para o tipo da coluna. Os dois testes abaixo verificam isso empiricamente contra
// colunas reais do schema desta fase: `custom_field_definitions.position` (integer) e
// `contacts.birthday` (date).
describe('applyFilterToQuery — combinador "or" com condições numéricas e de data', () => {
  let client: ReturnType<typeof createClient>
  let orgId: string

  beforeAll(async () => {
    const suffix = Date.now()
    await createConfirmedUser(`or-escape-typed-${suffix}@teste.local`, 'senha-teste-123')
    client = await signIn(`or-escape-typed-${suffix}@teste.local`, 'senha-teste-123')
    const { data: org, error } = await client.rpc('create_organization', {
      org_name: 'Or Escape Typed Org', org_slug: `or-escape-typed-org-${suffix}`,
    })
    if (error) throw error
    orgId = (org as { id: string }).id
  })

  it('encontra a linha por uma condição numérica (gt) combinada com or, sem o valor ficar preso como string', async () => {
    const { error: insertError } = await client.from('custom_field_definitions').insert([
      { organization_id: orgId, entity_type: 'lead', name: 'Campo Baixo', field_type: 'number', position: 5 },
      { organization_id: orgId, entity_type: 'lead', name: 'Campo Alto', field_type: 'number', position: 100 },
    ])
    if (insertError) throw insertError

    const state: FilterState = {
      combinator: 'or',
      conditions: [
        { field: 'position', operator: 'gt', value: 50 },
        { field: 'name', operator: 'eq', value: 'não deveria casar com nada' },
      ],
    }

    const base = client.from('custom_field_definitions').select('name, position').eq('organization_id', orgId)
    const { data, error } = await applyFilterToQuery(base, state, ['position', 'name'])

    expect(error).toBeNull()
    const rows = (data ?? []) as { name: string; position: number }[]
    // Se o cast para número falhasse (valor preso como string "50"), a comparação lt/gt no
    // Postgres lançaria erro ou se comportaria como comparação textual — nenhum dos dois
    // deixaria passar exatamente "Campo Alto" (position=100) excluindo "Campo Baixo" (position=5).
    expect(rows.map((r) => r.name)).toContain('Campo Alto')
    expect(rows.map((r) => r.name)).not.toContain('Campo Baixo')
  })

  it('encontra a linha por uma condição de data (after → gt) combinada com or', async () => {
    const { error: insertError } = await client.from('contacts').insert([
      { organization_id: orgId, name: 'Contato Antigo', birthday: '1990-05-15' },
      { organization_id: orgId, name: 'Contato Recente', birthday: '2000-01-01' },
    ])
    if (insertError) throw insertError

    const state: FilterState = {
      combinator: 'or',
      conditions: [
        { field: 'birthday', operator: 'after', value: '1995-01-01' },
        { field: 'name', operator: 'eq', value: 'não deveria casar com nada' },
      ],
    }

    const base = client.from('contacts').select('name, birthday').eq('organization_id', orgId)
    const { data, error } = await applyFilterToQuery(base, state, ['birthday', 'name'])

    expect(error).toBeNull()
    const names = (data ?? []).map((r) => (r as { name: string }).name)
    expect(names).toContain('Contato Recente')
    expect(names).not.toContain('Contato Antigo')
  })
})
