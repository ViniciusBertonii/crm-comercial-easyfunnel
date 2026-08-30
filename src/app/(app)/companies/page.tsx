import { createClient } from '@/lib/supabase/server'

import { CompaniesListClient } from './companies-list-client'

export default async function CompaniesPage({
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

  const [sortField, sortDir] = (params.sort ?? 'created_at:desc').split(':') as [string, 'asc' | 'desc']

  const { data: companiesRaw } = await supabase
    .from('companies')
    .select('*, company_tags(tag_id, tags(id, name, color))')
    .eq('organization_id', organizationId)
    .order(sortField, { ascending: sortDir === 'asc' })

  const companies = (companiesRaw ?? []).map((company) => ({
    ...company,
    tags: (company.company_tags ?? []).map((ct: { tags: { id: string; name: string; color: string } }) => ct.tags),
  }))

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

  return (
    <CompaniesListClient
      organizationId={organizationId}
      companies={companies as never}
      tags={tags ?? []}
      owners={owners}
      initialSort={{ field: sortField, direction: sortDir }}
    />
  )
}
