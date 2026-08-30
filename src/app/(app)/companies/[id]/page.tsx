import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CompanyDetailClient } from './company-detail-client'

export default async function CompanyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: company } = await supabase
    .from('companies')
    .select('*, company_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  if (!company) notFound()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: contacts } = await supabase.from('contacts').select('id, name, email').eq('company_id', id)
  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'company').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)

  const notes = (notesRaw ?? []).map((note) => {
    const profile = note.profiles as unknown as { full_name: string | null; email: string }
    return { id: note.id, content: note.content, author_name: profile.full_name ?? profile.email, pinned: note.pinned, created_at: note.created_at }
  })

  return (
    <CompanyDetailClient
      organizationId={organizationId}
      currentUserId={user!.id}
      company={{
        id: company.id, name: company.name, domain: company.domain,
        tags: (company.company_tags ?? []).map((ct: { tags: unknown }) => ct.tags) as never,
      }}
      contacts={contacts ?? []}
      availableTags={tags ?? []}
      activityLog={(activityLog ?? []) as never}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
    />
  )
}
