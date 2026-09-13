import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Sidebar } from '@/components/layout/sidebar'
import { Header } from '@/components/layout/header'
import { CommandPalette } from '@/components/layout/command-palette'
import { ThemeProvider } from '@/components/theme/theme-provider'
import { getUserThemeWithClient } from '@/server/theme'
import { getNavCountersWithClient } from '@/server/nav-counters'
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

  const organizationId = memberships[0].organization_id

  const [initialNotifications, initialUnreadCount, theme, counters, members] = await Promise.all([
    listNotificationsForUserWithClient(supabase, { limit: 10 }),
    countUnreadNotificationsWithClient(supabase),
    getUserThemeWithClient(supabase, user.id),
    getNavCountersWithClient(supabase, organizationId, user.id),
    supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('organization_id', organizationId),
  ])

  return (
    // ThemeProvider: fonte única do tema (menu do perfil + Configurações) e sincronia DOM/cookie.
    <ThemeProvider initialTheme={theme}>
      <div className="flex h-screen bg-fundo">
        <Sidebar
          organizationName={memberships[0].organizations?.name ?? ''}
          memberCount={members.count ?? 1}
          counters={counters}
        />
        <div className="flex flex-1 flex-col overflow-hidden">
          <Header
            userEmail={user.email!}
            organizationId={organizationId}
            initialNotifications={initialNotifications}
            initialUnreadCount={initialUnreadCount}
          />
          <main className="flex-1 overflow-y-auto p-6">{children}</main>
        </div>
        <CommandPalette />
      </div>
    </ThemeProvider>
  )
}
