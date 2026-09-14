import { defineConfig } from '@playwright/test'

// `npm run dev` é `next dev` puro e lê `.env.local`, que aponta para o Supabase na
// nuvem (dados de clientes reais). Os specs de e2e criam organizações, usuários e
// negócios de verdade — rodar isso contra `npm run dev` suja o banco de produção a
// cada execução. Por isso o e2e sobe com `npm run dev:test` (`.env.test`, Supabase
// local) numa porta separada (3100), no mesmo espírito da separação feita em
// `vitest.config.ts` para a suíte do Vitest.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:3100' },
  webServer: {
    command: 'npm run dev:test',
    url: 'http://localhost:3100',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
