import { createClient } from '@/lib/supabase/server'
import { decodeFilterState, applyFilterToQuery, resolveSortField } from '@/lib/filter-state'
import { DealsListClient } from './deals-list-client'
import { FILTERABLE_FIELDS, SORTABLE_FIELDS } from './deals-fields'

export default async function DealsPage({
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
  const [rawSortField, rawSortDir] = (params.sort ?? 'created_at:desc').split(':')
  const sortField = resolveSortField(rawSortField, SORTABLE_FIELDS)
  const sortDir: 'asc' | 'desc' = rawSortDir === 'asc' ? 'asc' : 'desc'

  let query = supabase
    .from('deals')
    .select('*, pipeline_stages(name), contacts(id, name), companies(id, name), deal_tags(tags(id, name, color))')
    .eq('organization_id', organizationId)
  query = applyFilterToQuery(query as never, filterState, FILTERABLE_FIELDS.map((f) => f.key)) as typeof query
  const { data: dealsRaw, error: listError } = await query.order(sortField, { ascending: sortDir === 'asc' })
  if (listError) throw listError

  const deals = (dealsRaw ?? []).map((deal) => ({
    id: deal.id,
    title: deal.title,
    value: deal.value,
    stage_name: (deal.pipeline_stages as { name: string } | null)?.name ?? '',
    contact: deal.contacts as { id: string; name: string } | null,
    company: deal.companies as { id: string; name: string } | null,
    owner_id: deal.owner_id,
    tags: (deal.deal_tags ?? []).map((dt: { tags: { id: string; name: string; color: string } }) => dt.tags),
  }))

  const { data: pipelinesRaw } = await supabase
    .from('pipelines').select('id, name, pipeline_stages(id, name, position, stage_type)').eq('organization_id', organizationId).order('created_at')
  const pipelines = (pipelinesRaw ?? []).map((p) => ({
    id: p.id, name: p.name,
    stages: [...(p.pipeline_stages ?? [])].sort((a, b) => a.position - b.position),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })
  const { data: companies } = await supabase.from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: contacts } = await supabase.from('contacts').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: savedViews } = await supabase
    .from('saved_views').select('*').eq('owner_id', user!.id).eq('entity_type', 'deal').order('created_at')

  return (
    <DealsListClient
      organizationId={organizationId}
      currentUserId={user!.id}
      deals={deals as never}
      tags={tags ?? []}
      owners={owners}
      pipelines={pipelines as never}
      availableCompanies={companies ?? []}
      availableContacts={contacts ?? []}
      savedViews={(savedViews ?? []) as never}
      initialFilter={filterState}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
