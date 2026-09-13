import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { InviteMemberForm } from '@/components/settings/invite-member-form'
import { ThemeToggle } from '@/components/theme/theme-toggle'
import { getUserThemeWithClient } from '@/server/theme'

export default async function SettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const theme = await getUserThemeWithClient(supabase, user!.id)

  const { data: memberships } = await supabase
    .from('memberships')
    .select('organization_id, role, organizations(id, name)')
    .eq('user_id', user!.id)
    .order('created_at', { ascending: true })

  const membership = memberships?.[0] ?? null

  const { data: members } = membership
    ? await supabase
        .from('memberships')
        .select('id, role, profiles(email, full_name)')
        .eq('organization_id', membership.organization_id)
    : { data: null }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <section>
        <h1 className="text-lg font-semibold text-gray-900">{membership?.organizations?.name}</h1>
        <p className="text-sm text-gray-500">Sua função: {membership?.role}</p>
      </section>

      <section>
        <h2 className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-texto-apagado">Aparência</h2>
        <ThemeToggle initialTheme={theme} />
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Membros</h2>
        <ul className="divide-y divide-gray-100">
          {members?.map((member) => (
            <li key={member.id} className="flex items-center justify-between py-2 text-sm">
              <span>{member.profiles?.full_name ?? member.profiles?.email}</span>
              <span className="text-gray-500">{member.role}</span>
            </li>
          ))}
        </ul>
      </section>

      {membership?.role === 'admin' && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Convidar membro</h2>
          <InviteMemberForm organizationId={membership.organization_id} />
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Vendas</h2>
        <Link href="/settings/pipelines" className="text-sm text-accent hover:underline">
          Configurar pipelines e motivos de perda
        </Link>
      </section>

      {(membership?.role === 'admin' || membership?.role === 'gestor') && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Equipes</h2>
          <Link href="/settings/teams" className="text-sm text-accent hover:underline">
            Gerenciar equipes
          </Link>
        </section>
      )}

      {(membership?.role === 'admin' || membership?.role === 'gestor') && (
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Permissões</h2>
          <Link href="/settings/permissions" className="text-sm text-accent hover:underline">
            Configurar visibilidade de registros
          </Link>
        </section>
      )}
    </div>
  )
}
