// Converte automações existentes do formato antigo (grafo, Fase 6) para o
// novo formato (lista de passos, Fase 9). Roda uma vez por ambiente e é
// idempotente: só converte quem ainda tem `steps is null`.
//
// SALVAGUARDA: este script grava dados de forma irreversível — o projeto
// Supabase está no plano Free, sem PITR/snapshot. A coluna `graph` (formato
// antigo) NÃO é removida por nenhuma migration desta fase, então ela
// continua sendo uma volta possível mesmo se `graph_legacy` estiver nulo;
// ainda assim, este script também garante `graph_legacy` (ver fix round 1
// abaixo) porque não é seguro depender só da ordem migration→script para
// essa cópia existir. Por isso o script nunca decide sozinho contra qual
// banco rodar: imprime a URL alvo antes de escrever e, se essa URL não for
// localhost/127.0.0.1 (ou seja, se for a nuvem == produção), exige a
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

// PostgREST corta em ~1000 linhas por resposta por padrão. Pagina com
// `.range()` ordenando por `id` (cursor estável) e lê TUDO antes de começar a
// gravar — assim a paginação de leitura não interage com as escritas que vão
// tirando linhas do filtro `steps is null` no meio do caminho.
const TAMANHO_PAGINA = 1000

type AutomacaoPendente = {
  id: string
  name: string
  graph: unknown
  graph_legacy: unknown
  steps: unknown
}

async function buscarPendentes(): Promise<AutomacaoPendente[]> {
  const todas: AutomacaoPendente[] = []
  let offset = 0
  for (;;) {
    const { data, error } = await supabase
      .from('automations')
      .select('id, name, graph, graph_legacy, steps')
      .is('steps', null)
      .order('id', { ascending: true })
      .range(offset, offset + TAMANHO_PAGINA - 1)
    if (error) throw new Error(`Falha ao ler automações: ${error.message}`)

    todas.push(...(data ?? []))
    if (!data || data.length < TAMANHO_PAGINA) break
    offset += TAMANHO_PAGINA
    console.log(`Página cheia (${TAMANHO_PAGINA} linhas) — buscando a próxima...`)
  }
  return todas
}

async function main() {
  const pendentes = await buscarPendentes()

  console.log(`Automações a converter: ${pendentes.length}`)
  let convertidas = 0
  let recusadas = 0

  for (const automacao of pendentes) {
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
    // Lista vazia é legítima quando vem de uma automação nova, criada pela UI
    // da Fase 9 direto em `steps` — mas aqui a fonte é sempre um `graph`
    // legado, e um grafo com 0 passos convertidos é sinal de gatilho sem
    // nenhuma saída (ou grafo degenerado). Numa migração sem volta, recusar e
    // reportar é mais seguro que gravar silenciosamente um automação "vazia".
    if (validacao.steps.length === 0) {
      console.error(
        `RECUSADA ${automacao.id} (${automacao.name}): conversão resultou em lista vazia de passos — não gravado.`,
      )
      recusadas++
      continue
    }
    const { error: updateError } = await supabase
      .from('automations')
      .update({
        steps: resultado.steps as never,
        // Garante o backup mesmo se a migration de schema (que faz o
        // backfill único no momento em que roda) não tiver alcançado esta
        // linha — automações criadas entre o deploy da migration e a
        // execução deste script nascem com `graph_legacy` nulo. Gravando
        // aqui, o backup passa a depender só deste script, não da ordem
        // migration→script.
        graph_legacy: (automacao.graph_legacy ?? automacao.graph) as never,
      })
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
