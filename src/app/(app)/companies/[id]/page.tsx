import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { CompanyDetailClient } from './company-detail-client'

export default async function CompanyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()

  const { data: company, error: recordError } = await supabase
    .from('companies')
    .select('*, company_tags(tags(id, name, color))')
    .eq('id', id)
    .maybeSingle()

  // `.maybeSingle()` devolve data: null / error: null quando não há linha (que é o notFound()
  // logo abaixo) e um error de verdade só quando a query em si falhou — os dois casos não podem
  // ser confundidos, então o erro é lançado antes do notFound.
  if (recordError) throw recordError
  if (!company) notFound()

  // A organização vem do próprio registro carregado, não da primeira membership do usuário: a
  // RLS deixa carregar um registro de qualquer organização do usuário, então um usuário em duas
  // organizações abrindo um registro da segunda receberia o organization_id da primeira — e
  // passaria a ler tags/campos personalizados da organização errada e a gravar tags e valores de
  // campo com organization_id que não bate com o do registro.
  const organizationId = company.organization_id

  const { data: contacts } = await supabase.from('contacts').select('id, name, email').eq('company_id', id)
  const { data: dealsRaw } = await supabase
    .from('deals').select('id, title, pipeline_stages(name)').eq('company_id', id)
  const deals = (dealsRaw ?? []).map((deal) => ({
    id: deal.id, title: deal.title, stage_name: (deal.pipeline_stages as { name: string } | null)?.name ?? '',
  }))
  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', id).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', id).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'company').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', id)
  const { data: openTasksRaw } = await supabase
    .from('tasks').select('id, title, type, priority, owner_id, due_date, due_time')
    .eq('company_id', id).eq('status', 'pending').order('due_date', { ascending: true, nullsFirst: false })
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

  return (
    <CompanyDetailClient
      organizationId={organizationId}
      company={{
        id: company.id, name: company.name, domain: company.domain,
        tags: (company.company_tags ?? []).map((ct: { tags: unknown }) => ct.tags) as never,
      }}
      contacts={contacts ?? []}
      deals={deals}
      availableTags={tags ?? []}
      activityLog={(activityLog ?? []) as never}
      notes={notes}
      customFieldDefinitions={(customFieldDefinitions ?? []) as never}
      customFieldValues={customFieldValues ?? []}
      openTasks={openTasksRaw ?? []}
      owners={owners}
    />
  )
}
