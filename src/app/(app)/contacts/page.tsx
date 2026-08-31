import { createClient } from '@/lib/supabase/server'
import { decodeFilterState, applyFilterToQuery, resolveSortField } from '@/lib/filter-state'
import { ContactsListClient } from './contacts-list-client'
import { FILTERABLE_FIELDS, SORTABLE_FIELDS } from './contacts-fields'

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const filterState = decodeFilterState(params.filter)
  // `sort` e `filter` vêm da URL: o campo de ordenação é validado contra as colunas ordenáveis
  // da tela (senão `.order()` recebe uma coluna arbitrária) e as condições de filtro contra
  // FILTERABLE_FIELDS, dentro de applyFilterToQuery.
  const [rawSortField, rawSortDir] = (params.sort ?? 'created_at:desc').split(':')
  const sortField = resolveSortField(rawSortField, SORTABLE_FIELDS)
  const sortDir: 'asc' | 'desc' = rawSortDir === 'asc' ? 'asc' : 'desc'

  let query = supabase
    .from('contacts')
    .select('*, contact_tags(tag_id, tags(id, name, color))')
    .eq('organization_id', organizationId)
  query = applyFilterToQuery(query as never, filterState, FILTERABLE_FIELDS.map((f) => f.key)) as typeof query
  const { data: contactsRaw, error: listError } = await query.order(sortField, { ascending: sortDir === 'asc' })
  // Um erro real da query (filtro/ordenação inválidos, coluna inexistente) não pode virar lista
  // vazia: para o usuário de um CRM isso é indistinguível de perda de dados. Lançar deixa o
  // error boundary do Next.js aparecer em vez do empty state.
  if (listError) throw listError

  const contacts = (contactsRaw ?? []).map((contact) => ({
    ...contact,
    tags: (contact.contact_tags ?? []).map((ct: { tags: { id: string; name: string; color: string } }) => ct.tags),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })
  const { data: companies } = await supabase
    .from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: savedViews } = await supabase
    .from('saved_views').select('*').eq('owner_id', user!.id).eq('entity_type', 'contact').order('created_at')

  return (
    <ContactsListClient
      organizationId={organizationId}
      currentUserId={user!.id}
      contacts={contacts as never}
      tags={tags ?? []}
      owners={owners}
      companies={companies ?? []}
      savedViews={(savedViews ?? []) as never}
      initialFilter={filterState}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
