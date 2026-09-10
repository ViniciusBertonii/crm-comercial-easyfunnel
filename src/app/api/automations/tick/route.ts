import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { processAutomationTickWithClient, processDueEnrollments } from '@/server/automation-engine'

export async function POST(request: Request) {
  const secret = request.headers.get('x-automation-secret')
  if (!secret || secret !== process.env.AUTOMATION_CRON_SECRET) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  const supabase = createAdminClient()

  // Duas filas convivem: os `automation_jobs` (motor antigo, em produção) e as
  // `automation_enrollments` (motor da Fase 9.1). As duas são drenadas no
  // mesmo tick, um lote de cada.
  const jobs = await processAutomationTickWithClient(supabase)

  // O lote de inscrições é guardado: se ele explodir, os jobs já processados
  // acima ainda são reportados em vez de virarem um 500 que perde o número.
  // O caminho dos jobs continua propagando como antes (500 visível nos logs
  // da Vercel) — é o comportamento que já estava em produção.
  let enrollments = { processed: 0, completed: 0, waiting: 0, failed: 0 }
  try {
    enrollments = await processDueEnrollments(supabase, { now: new Date().toISOString() })
  } catch (err) {
    console.error('Falha ao processar o lote de inscrições vencidas:', err)
  }

  return NextResponse.json({
    // `processed` continua sendo o total do tick (é o que o cron e os testes
    // existentes leem); o detalhe por fila vem ao lado.
    processed: jobs.processed + enrollments.processed,
    jobs,
    enrollments,
  })
}
