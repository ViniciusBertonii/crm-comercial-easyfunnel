import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.types'
import { runSeed } from '../src/server/seed'

const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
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
