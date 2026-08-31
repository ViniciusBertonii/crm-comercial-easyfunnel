import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'

export type SearchResult = { type: 'lead' | 'contact' | 'company' | 'deal'; id: string; name: string; subtitle: string | null }

type PersonRow = { id: string; name: string; email: string | null; phone: string | null }
type CompanyRow = { id: string; name: string; domain: string | null }
type DealRow = { id: string; title: string; value: number | null }

/**
 * Busca por padrão ilike em várias colunas via chamadas .ilike() separadas (mescladas com
 * dedupe), em vez de um único .or('col.ilike.valor,...'). Evita interpolar `pattern` bruto numa
 * expressão .or() do PostgREST — vírgulas/parênteses no termo buscado (comuns em telefone
 * brasileiro, ex. "(11) 98888-7777") quebrariam a sintaxe (mesma classe de bug já corrigida nas
 * Tasks 10 e 17).
 */
async function searchPeople(
  supabase: SupabaseClient<Database>,
  table: 'leads' | 'contacts',
  organizationId: string,
  pattern: string
): Promise<PersonRow[]> {
  const seen = new Set<string>()
  const rows: PersonRow[] = []
  for (const column of ['name', 'email', 'phone'] as const) {
    const { data, error } = await supabase
      .from(table).select('id, name, email, phone')
      .eq('organization_id', organizationId).ilike(column, pattern).limit(5)
    if (error) throw new Error(`Não foi possível buscar em ${table}.`)
    for (const row of data ?? []) {
      if (!seen.has(row.id)) { seen.add(row.id); rows.push(row) }
    }
  }
  return rows.slice(0, 5)
}

async function searchCompanies(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  pattern: string
): Promise<CompanyRow[]> {
  const seen = new Set<string>()
  const rows: CompanyRow[] = []
  for (const column of ['name', 'domain'] as const) {
    const { data, error } = await supabase
      .from('companies').select('id, name, domain')
      .eq('organization_id', organizationId).ilike(column, pattern).limit(5)
    if (error) throw new Error('Não foi possível buscar em companies.')
    for (const row of data ?? []) {
      if (!seen.has(row.id)) { seen.add(row.id); rows.push(row) }
    }
  }
  return rows.slice(0, 5)
}

function formatDealSubtitle(value: number | null): string | null {
  if (value === null) return null
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Busca por título com .ilike() direto (não .or()) — mesmo motivo de searchPeople/searchCompanies. */
async function searchDeals(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  pattern: string
): Promise<DealRow[]> {
  const { data, error } = await supabase
    .from('deals').select('id, title, value')
    .eq('organization_id', organizationId).ilike('title', pattern).limit(5)
  if (error) throw new Error('Não foi possível buscar em deals.')
  return data ?? []
}

export async function searchEntitiesWithClient(
  supabase: SupabaseClient<Database>,
  organizationId: string,
  query: string
): Promise<SearchResult[]> {
  const trimmed = query.trim()
  if (!trimmed) return []
  const pattern = `%${trimmed}%`

  const [leads, contacts, companies, deals] = await Promise.all([
    searchPeople(supabase, 'leads', organizationId, pattern),
    searchPeople(supabase, 'contacts', organizationId, pattern),
    searchCompanies(supabase, organizationId, pattern),
    searchDeals(supabase, organizationId, pattern),
  ])

  return [
    ...leads.map((l) => ({ type: 'lead' as const, id: l.id, name: l.name, subtitle: l.email ?? l.phone })),
    ...contacts.map((c) => ({ type: 'contact' as const, id: c.id, name: c.name, subtitle: c.email ?? c.phone })),
    ...companies.map((co) => ({ type: 'company' as const, id: co.id, name: co.name, subtitle: co.domain })),
    ...deals.map((d) => ({ type: 'deal' as const, id: d.id, name: d.title, subtitle: formatDealSubtitle(d.value) })),
  ]
}
