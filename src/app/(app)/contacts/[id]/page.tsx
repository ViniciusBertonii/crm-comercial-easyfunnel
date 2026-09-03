import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { listTimelineMessagesWithClient } from '@/server/conversation-timeline'
import { mostRecentTimestamp } from '@/lib/contacts'
import { ContactDetailClient } from './contact-detail-client'

export default async function ContactDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const { data: contact, error: recordError } = await supabase
    .from('contacts')
    .select('*, companies(id, name), contact_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  // `.maybeSingle()` devolve data: null / error: null quando não há linha (que é o notFound()
  // logo abaixo) e um error de verdade só quando a query em si falhou — os dois casos não podem
  // ser confundidos, então o erro é lançado antes do notFound.
  if (recordError) throw recordError
  if (!contact) notFound()

  // A organização vem do próprio registro carregado, não da primeira membership do usuário: a
  // RLS deixa carregar um registro de qualquer organização do usuário, então um usuário em duas
  // organizações abrindo um registro da segunda receberia o organization_id da primeira — e
  // passaria a ler tags/campos personalizados da organização errada e a gravar tags e valores de
  // campo com organization_id que não bate com o do registro.
  const organizationId = contact.organization_id

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: companies } = await supabase
    .from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: dealsRaw } = await supabase
    .from('deals').select('id, title, pipeline_stages(name)').eq('contact_id', id)
  const deals = (dealsRaw ?? []).map((deal) => ({
    id: deal.id, title: deal.title, stage_name: (deal.pipeline_stages as { name: string } | null)?.name ?? '',
  }))
  const { data: lastActivityRaw } = await supabase
    .from('activities').select('occurred_at').eq('contact_id', id).order('occurred_at', { ascending: false }).limit(1).maybeSingle()
  const { data: lastConversationRaw } = await supabase
    .from('conversations').select('last_message_at').eq('contact_id', id).order('last_message_at', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
  const lastInteractionAt = mostRecentTimestamp([lastActivityRaw?.occurred_at, lastConversationRaw?.last_message_at])
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'contact').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)
  const { data: openTasksRaw } = await supabase
    .from('tasks').select('id, title, type, priority, owner_id, due_date, due_time')
    .eq('contact_id', id).eq('status', 'pending').order('due_date', { ascending: true, nullsFirst: false })
  const { data: members } = await supabase
    .from('memberships').select('user_id, profiles(id, full_name, email)').eq('organization_id', organizationId)
  const owners = (members ?? []).map((m) => {
    const profile = m.profiles as unknown as { id: string; full_name: string | null; email: string }
    return { id: profile.id, name: profile.full_name ?? profile.email }
  })

  const notes = (notesRaw ?? []).map((note) => {
    const profile = note.profiles as unknown as { full_name: string | null; email: string }
    return { id: note.id, content: note.content, author_name: profile.full_name ?? profile.email, pinned: note.pinned, created_at: note.created_at }
  })

  const timelineMessages = await listTimelineMessagesWithClient(supabase, { type: 'contact', id })

  return (
    <ContactDetailClient
      organizationId={organizationId}
      contact={{
        id: contact.id, name: contact.name, email: contact.email, phone: contact.phone,
        company: contact.companies as unknown as { id: string; name: string } | null,
        converted_from_lead_id: contact.converted_from_lead_id,
        tags: (contact.contact_tags ?? []).map((ct: { tags: unknown }) => ct.tags) as never,
      }}
      availableTags={tags ?? []}
      availableCompanies={companies ?? []}
      deals={deals}
      activityLog={(activityLog ?? []) as never}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
      openTasks={openTasksRaw ?? []}
      owners={owners}
      timelineMessages={timelineMessages}
      lastInteractionAt={lastInteractionAt}
    />
  )
}
