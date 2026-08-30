import { createClient } from '@/lib/supabase/server'
import { decodeFilterState, applyFilterToQuery } from '@/lib/filter-state'
import { LeadsListClient } from './leads-list-client'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const params = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships')
    .select('organization_id')
    .eq('user_id', user!.id)
    .order('created_at')
    .limit(1)
    .maybeSingle()

  const organizationId = membership!.organization_id
  const filterState = decodeFilterState(params.filter)
  const [sortField, sortDir] = (params.sort ?? 'created_at:desc').split(':') as [string, 'asc' | 'desc']

  let query = supabase
    .from('leads')
    .select('*, lead_tags(tag_id, tags(id, name, color))')
    .eq('organization_id', organizationId)
  query = applyFilterToQuery(query as never, filterState) as typeof query
  const { data: leadsRaw } = await query.order(sortField, { ascending: sortDir === 'asc' })

  const leads = (leadsRaw ?? []).map((lead) => ({
    ...lead,
    tags: (lead.lead_tags ?? []).map((lt: { tags: { id: string; name: string; color: string } }) => lt.tags),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships')
    .select('user_id, profiles(id, full_name, email)')
    .eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })
  const { data: companies } = await supabase
    .from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: savedViews } = await supabase
    .from('saved_views').select('*').eq('owner_id', user!.id).eq('entity_type', 'lead').order('created_at')

  return (
    <LeadsListClient
      organizationId={organizationId}
      currentUserId={user!.id}
      leads={leads as never}
      tags={tags ?? []}
      owners={owners}
      companies={companies ?? []}
      savedViews={(savedViews ?? []) as never}
      initialFilter={filterState}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
