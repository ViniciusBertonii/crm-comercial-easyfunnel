import { createClient } from '@/lib/supabase/server'
import { SettingsPipelinesClient } from './settings-pipelines-client'

export default async function SettingsPipelinesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: membership } = await supabase
    .from('memberships').select('organization_id').eq('user_id', user!.id).order('created_at').limit(1).maybeSingle()
  const organizationId = membership!.organization_id

  const { data: pipelinesRaw, error } = await supabase
    .from('pipelines')
    .select('*, pipeline_stages(*)')
    .eq('organization_id', organizationId)
    .order('created_at')
  if (error) throw error

  const { data: lossReasons } = await supabase
    .from('loss_reasons').select('*').eq('organization_id', organizationId).order('label')

  return (
    <SettingsPipelinesClient
      organizationId={organizationId}
      pipelines={(pipelinesRaw ?? []) as never}
      lossReasons={lossReasons ?? []}
    />
  )
}
