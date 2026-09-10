import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { processAutomationTickWithClient } from '@/server/automation-engine'
import { processDueEnrollments, type ProcessDueEnrollmentsResult } from '@/server/automation-enrollments'

// 60 é o TETO DE DURAÇÃO DE FUNÇÃO DO PLANO HOBBY DA VERCEL, que é o plano
// deste projeto (verificado na API da Vercel) — não um número escolhido por
// gosto. Declarar acima disso faz o deploy de produção FALHAR. Se o projeto
// um dia subir para o plano Pro, é aqui que este número aumenta.
//
// Declarado explicitamente em vez de herdar o default da plataforma porque o
// lease do claim de inscrições (`p_lease_seconds`, 900s) tem que ficar
// folgadamente ACIMA deste teto. Se os dois fossem iguais, a rodada
// terminaria exatamente quando o lease dela vence e o tick seguinte
// reivindicaria a cauda do lote que esta rodada ainda está processando.
export const maxDuration = 60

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
  let enrollments: ProcessDueEnrollmentsResult & { error?: string } =
    { processed: 0, completed: 0, waiting: 0, failed: 0 }
  try {
    enrollments = await processDueEnrollments(supabase, { now: new Date().toISOString() })
  } catch (err) {
    // O erro vai no payload, e não só no log: sem isto, "não havia nada a
    // fazer" e "a fila explodiu" são o mesmo 200 com zeros, e o cron fica
    // verde para sempre enquanto nenhuma inscrição anda.
    const mensagem = err instanceof Error ? err.message : 'Erro desconhecido.'
    enrollments = { ...enrollments, error: mensagem }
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
