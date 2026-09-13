import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { listAutomationsForOrgWithClient } from '@/server/automations'
import { AutomationCard } from '@/components/automations/automation-card'
import { PlaceholderPage } from '@/components/empty-states/placeholder-page'

export default async function AutomationsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id
  const automations = await listAutomationsForOrgWithClient(supabase, organizationId)

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-texto-forte">Automações</h1>
        <Link href="/automations/new" className="rounded-md bg-destaque px-3 py-1.5 text-sm font-medium text-sobre-destaque hover:bg-destaque/90">
          Nova automação
        </Link>
      </div>
      {automations.length === 0 ? (
        <PlaceholderPage
          title="Nenhuma automação criada"
          description="Crie regras de gatilho, condição e ação para automatizar tarefas repetitivas da sua operação comercial."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {automations.map((a) => <AutomationCard key={a.id} automation={a} />)}
        </div>
      )}
    </div>
  )
}
