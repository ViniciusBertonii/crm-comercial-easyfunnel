import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ContactDetailClient } from './contact-detail-client'

export default async function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: contact } = await supabase
    .from('contacts')
    .select('*, companies(id, name), contact_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  if (!contact) notFound()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: companies } = await supabase
    .from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'contact').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)

  const notes = (notesRaw ?? []).map((note) => {
    const profile = note.profiles as unknown as { full_name: string | null; email: string }
    return { id: note.id, content: note.content, author_name: profile.full_name ?? profile.email, pinned: note.pinned, created_at: note.created_at }
  })

  return (
    <ContactDetailClient
      organizationId={organizationId}
      currentUserId={user!.id}
      contact={{
        id: contact.id, name: contact.name, email: contact.email, phone: contact.phone,
        company: contact.companies as unknown as { id: string; name: string } | null,
        converted_from_lead_id: contact.converted_from_lead_id,
        tags: (contact.contact_tags ?? []).map((ct: { tags: unknown }) => ct.tags) as never,
      }}
      availableTags={tags ?? []}
      availableCompanies={companies ?? []}
      activityLog={(activityLog ?? []) as never}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
    />
  )
}
