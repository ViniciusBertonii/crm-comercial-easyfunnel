import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.types'
import { runSeed } from '../src/server/seed'

// SALVAGUARDA: `npm run seed` usa `.env.local`, que aponta para o projeto Supabase de
// PRODUÇÃO (ver README) — não existe `.env.local.test`/script separado para o seed hoje. O
// script é idempotente (não duplica a organização demo em reexecuções), mas ainda assim cria
// usuários e dados reais na nuvem se rodado sem querer contra ela. Mesmo padrão de
// `scripts/migrate-graph-to-steps.ts`: imprime a URL alvo antes de escrever, e exige
// CONFIRMO_PRODUCAO=1 quando essa URL não é localhost/127.0.0.1.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(supabaseUrl)

console.log(`Alvo: ${supabaseUrl}`)
if (!isLocal && process.env.CONFIRMO_PRODUCAO !== '1') {
  console.error(
    'RECUSADO: a URL acima não é local (127.0.0.1/localhost) — é o projeto na nuvem. ' +
      'O seed cria organização, usuários e dados reais lá. Se você tem certeza de que quer ' +
      'rodar contra esse ambiente, rode novamente com CONFIRMO_PRODUCAO=1 no ambiente.',
  )
  process.exit(1)
}

const admin = createClient<Database>(
  supabaseUrl,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

runSeed(admin)
  .then((result) => {
    console.log(
      result.created
        ? `Organização de demonstração criada (id: ${result.organizationId}).`
        : `Organização de demonstração já existia (id: ${result.organizationId}).`
    )
  })
  .catch((error) => {
    console.error('Erro ao rodar o seed:', error)
    process.exit(1)
  })
