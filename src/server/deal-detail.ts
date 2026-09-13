import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database.types'
import { listTimelineMessagesWithClient } from '@/server/conversation-timeline'

export type DealDetail = {
  organizationId: string
  deal: {
    id: string
    title: string
    value: number | null
    stage_id: string
    stage_name: string
    stage_entered_at: string
    contact: { id: string; name: string } | null
    company: { id: string; name: string } | null
    expected_close_date: string | null
    probability: number | null
    source: string | null
    owner_id: string | null
    created_at: string
    tags: { id: string; name: string; color: string }[]
  }
  availableTags: unknown[]
  availableCompanies: { id: string; name: string }[]
  availableContacts: { id: string; name: string }[]
  activityLog: unknown[]
  notes: { id: string; content: string; author_name: string; pinned: boolean; created_at: string }[]
  customFieldDefinitions: unknown[]
  customFieldValues: unknown[]
  openTasks: { id: string; title: string; type: string; priority: string; owner_id: string | null; due_date: string | null; due_time: string | null }[]
  owners: { id: string; name: string }[]
  timelineMessages: Awaited<ReturnType<typeof listTimelineMessagesWithClient>>
}

/** `null` quando o negócio não existe ou a RLS não deixa este usuário vê-lo. */
export async function loadDealDetailWithClient(
  supabase: SupabaseClient<Database>,
  dealId: string,
): Promise<DealDetail | null> {
  const { data: deal, error: recordError } = await supabase
    .from('deals')
    .select(
      'id, title, value, stage_id, stage_entered_at, expected_close_date, probability, source, owner_id, created_at, organization_id, pipeline_stages(name), contacts(id, name), companies(id, name), deal_tags(tags(id, name, color))'
    )
    .eq('id', dealId)
    .maybeSingle()

  // `.maybeSingle()` devolve data: null / error: null quando não há linha, e um error de verdade
  // só quando a query em si falhou. Os dois casos não podem ser confundidos: "não existe (ou a
  // RLS não deixa ver)" é o `null` devolvido abaixo, que a página traduz em `notFound()` e o
  // painel do quadro traduz em "não abre"; já uma consulta que falhou tem de estourar, senão um
  // erro de banco viraria silenciosamente um 404. Por isso o erro é verificado primeiro.
  if (recordError) throw recordError
  if (!deal) return null

  // A organização vem do próprio registro carregado, não da primeira membership do usuário: a
  // RLS deixa carregar um registro de qualquer organização do usuário, então um usuário em duas
  // organizações abrindo um registro da segunda receberia o organization_id da primeira — e
  // passaria a ler tags/campos personalizados da organização errada e a gravar tags e valores de
  // campo com organization_id que não bate com o do registro.
  const organizationId = deal.organization_id

  const { data: tags } = await supabase.from('tags').select('*').eq('organization_id', organizationId).order('name')
  const { data: companies } = await supabase.from('companies').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: contacts } = await supabase.from('contacts').select('id, name').eq('organization_id', organizationId).order('name')
  const { data: activityLog } = await supabase
    .from('activity_log').select('*').eq('record_id', dealId).order('created_at', { ascending: false })
  const { data: notesRaw } = await supabase
    .from('notes').select('*, profiles(full_name, email)').eq('record_id', dealId).order('created_at', { ascending: false })
  const { data: customFieldDefinitions } = await supabase
    .from('custom_field_definitions').select('*').eq('organization_id', organizationId).eq('entity_type', 'deal').order('position')
  const { data: customFieldValues } = await supabase.from('custom_field_values').select('*').eq('record_id', dealId)
  const { data: openTasksRaw } = await supabase
    .from('tasks').select('id, title, type, priority, owner_id, due_date, due_time')
    .eq('deal_id', dealId).eq('status', 'pending').order('due_date', { ascending: true, nullsFirst: false })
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

  const timelineMessages = await listTimelineMessagesWithClient(supabase, { type: 'deal', id: dealId })

  return {
    organizationId,
    deal: {
      id: deal.id, title: deal.title, value: deal.value,
      stage_id: deal.stage_id,
      stage_name: (deal.pipeline_stages as { name: string } | null)?.name ?? '',
      stage_entered_at: deal.stage_entered_at,
      contact: deal.contacts as { id: string; name: string } | null,
      company: deal.companies as { id: string; name: string } | null,
      expected_close_date: deal.expected_close_date,
      probability: deal.probability,
      source: deal.source,
      owner_id: deal.owner_id,
      created_at: deal.created_at,
      tags: (deal.deal_tags ?? []).map((dt: { tags: unknown }) => dt.tags) as never,
    },
    availableTags: tags ?? [],
    availableCompanies: companies ?? [],
    availableContacts: contacts ?? [],
    activityLog: (activityLog ?? []) as never,
    notes,
    customFieldDefinitions: (customFieldDefinitions ?? []) as never,
    customFieldValues: customFieldValues ?? [],
    openTasks: openTasksRaw ?? [],
    owners,
    timelineMessages,
  }
}
