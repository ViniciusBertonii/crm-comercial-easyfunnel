import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Sidebar } from '@/components/layout/sidebar'
import { Header } from '@/components/layout/header'
import { CommandPalette } from '@/components/layout/command-palette'
import { listNotificationsForUserWithClient, countUnreadNotificationsWithClient } from '@/server/notifications'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  // `.order('created_at')` (mesma correção já propagada para todas as páginas): sem ordem
  // explícita o Postgres não garante qual membership vem primeiro, então o organizationId que
  // alimenta o <Header> — e com ele a busca global — poderia alternar entre as organizações do
  // usuário de uma requisição para outra.
  const { data: memberships } = await supabase
    .from('memberships')
    .select('organization_id, role, organizations(name)')
    .eq('user_id', user.id)
    .order('created_at')

  if (!memberships || memberships.length === 0) redirect('/onboarding')

  const [initialNotifications, initialUnreadCount] = await Promise.all([
    listNotificationsForUserWithClient(supabase, { limit: 10 }),
    countUnreadNotificationsWithClient(supabase),
  ])

  return (
    <div className="flex h-screen bg-gray-25">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          userEmail={user.email!}
          organizationName={memberships[0].organizations?.name ?? ''}
          organizationId={memberships[0].organization_id}
          initialNotifications={initialNotifications}
          initialUnreadCount={initialUnreadCount}
        />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
      <CommandPalette />
    </div>
  )
}
