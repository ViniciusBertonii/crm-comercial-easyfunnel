import { createClient } from '@/lib/supabase/server'
import {
  listConversationsForInboxWithClient, listInboxSubjectsWithClient,
} from '@/server/conversations'
import { ConversationsShell } from './conversations-shell'

export default async function ConversationsLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id, role')
    .eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const [{ entries: conversations, nextCursor }, subjects] = await Promise.all([
    listConversationsForInboxWithClient(supabase, organizationId),
    listInboxSubjectsWithClient(supabase, organizationId),
  ])

  return (
    // A `<main>` do layout do grupo (app) já é `flex-1 overflow-y-auto p-6` — h-full aqui
    // preenche exatamente o espaço de conteúdo restante (altura da viewport menos o header de
    // 3.5rem e o padding do main), sem precisar recalcular esses valores à mão e sem gerar
    // scrollbar de página.
    <div className="grid h-full min-h-0 grid-cols-[320px_1fr]">
      <ConversationsShell
        organizationId={organizationId}
        conversations={conversations}
        nextCursor={nextCursor}
        role={membership!.role}
        currentUserId={user!.id}
        subjects={subjects}
      />
      <div className="overflow-hidden">{children}</div>
    </div>
  )
}
