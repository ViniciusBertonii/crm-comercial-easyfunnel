'use server'

import { createClient } from '@/lib/supabase/server'
import { createDefaultPipelineWithClient } from './pipelines'

export async function createDefaultPipeline(organizationId: string, name: string) {
  const supabase = await createClient()
  return createDefaultPipelineWithClient(supabase, organizationId, name)
}
