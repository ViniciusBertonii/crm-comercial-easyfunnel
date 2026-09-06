import { createClient } from '@/lib/supabase/server'
import { listConversationsForInboxWithClient } from '@/server/conversations'
import { defaultInboxFilter } from '@/lib/conversations'
import { ConversationsShell } from './conversations-shell'

export default async function ConversationsLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const { data: membership } = await supabase
    .from('memberships').select('organization_id, role')
    .eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  // Achado 1 da fix wave final da 8.4: a primeira página já precisa carregar sob o filtro
  // padrão do papel do usuário (`defaultInboxFilter`) — carregá-la sem filtro nenhum e deixar o
  // `ConversationList` filtrar no cliente só sobre esse prefixo escondia conversas reais em
  // organizações com mais linhas do que cabe numa página (vendedor com conversas atribuídas mais
  // antigas que a página, aba "Arquivadas" sempre vazia, contador de não lidas subestimado).
  const filter = defaultInboxFilter(membership!.role)
  const { entries: conversations, nextCursor, unreadTotal } = await listConversationsForInboxWithClient(
    supabase, organizationId, { filter, currentUserId: user!.id },
  )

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
        initialUnreadTotal={unreadTotal}
        role={membership!.role}
        currentUserId={user!.id}
      />
      <div className="overflow-hidden">{children}</div>
    </div>
  )
}
