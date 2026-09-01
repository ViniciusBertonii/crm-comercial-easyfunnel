import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { processAutomationTickWithClient } from '@/server/automation-engine'

export async function POST(request: Request) {
  const secret = request.headers.get('x-automation-secret')
  if (!secret || secret !== process.env.AUTOMATION_CRON_SECRET) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  const supabase = createAdminClient()
  const result = await processAutomationTickWithClient(supabase)
  return NextResponse.json(result)
}
