// Converte automações existentes do formato antigo (grafo, Fase 6) para o
// novo formato (lista de passos, Fase 9). Roda uma vez por ambiente e é
// idempotente: só converte quem ainda tem `steps is null`.
//
// SALVAGUARDA: este script grava dados de forma irreversível (o projeto
// Supabase está no plano Free, sem PITR/snapshot — `graph_legacy` é a única
// cópia de segurança que existe). Por isso ele nunca decide sozinho contra
// qual banco rodar: imprime a URL alvo antes de escrever e, se essa URL não
// for localhost/127.0.0.1 (ou seja, se for a nuvem == produção), exige a
// variável de ambiente CONFIRMO_PRODUCAO=1 para prosseguir. Sem ela, aborta
// sem tocar em nada.
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.types'
import { graphToSteps } from '../src/lib/automations/graph-to-steps'
import { validateSteps } from '../src/lib/automations/steps'
import type { AutomationGraph } from '../src/lib/automation-graph'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(supabaseUrl)

console.log(`Alvo: ${supabaseUrl}`)
if (!isLocal && process.env.CONFIRMO_PRODUCAO !== '1') {
  console.error(
    'RECUSADO: a URL acima não é local (127.0.0.1/localhost). ' +
      'Esta é uma migração irreversível e o projeto não tem backup (plano Free, sem PITR). ' +
      'Se você tem certeza de que quer rodar contra esse ambiente, rode novamente com ' +
      'CONFIRMO_PRODUCAO=1 no ambiente.',
  )
  process.exit(1)
}

const supabase = createClient<Database>(
  supabaseUrl,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

async function main() {
  const { data, error } = await supabase
    .from('automations')
    .select('id, name, graph, steps')
    .is('steps', null)
  if (error) throw new Error(`Falha ao ler automações: ${error.message}`)

  console.log(`Automações a converter: ${data?.length ?? 0}`)
  let convertidas = 0
  let recusadas = 0

  for (const automacao of data ?? []) {
    const resultado = graphToSteps(automacao.graph as unknown as AutomationGraph)
    if (!resultado.ok) {
      console.error(`RECUSADA ${automacao.id} (${automacao.name}): ${resultado.reason}`)
      recusadas++
      continue
    }
    // Cinto e suspensório: o que vai para o banco passa pelo mesmo validador
    // que o motor usa para ler. Uma conversão que não valida não é gravada.
    const validacao = validateSteps(resultado.steps)
    if (!validacao.valid) {
      console.error(`RECUSADA ${automacao.id} (${automacao.name}): ${validacao.errors.join('; ')}`)
      recusadas++
      continue
    }
    const { error: updateError } = await supabase
      .from('automations')
      .update({ steps: resultado.steps as never })
      .eq('id', automacao.id)
    if (updateError) {
      console.error(`FALHA AO GRAVAR ${automacao.id}: ${updateError.message}`)
      recusadas++
      continue
    }
    convertidas++
    console.log(`ok ${automacao.id} (${automacao.name}) — ${resultado.steps.length} passos`)
  }

  console.log(`\nConvertidas: ${convertidas} | Recusadas: ${recusadas}`)
  if (recusadas > 0) process.exitCode = 1
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
