import { createClient } from '@/lib/supabase/server'
import { NewAutomationClient } from '@/components/automations/new-automation-client'

export default async function NewAutomationPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()

  return <NewAutomationClient organizationId={membership!.organization_id} />
}
