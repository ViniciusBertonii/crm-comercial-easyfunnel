import path from 'path'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'
import { config as loadEnv } from 'dotenv'

// `.env.local` primeiro (nuvem, usado pelo `npm run dev`), depois `.env.test` com `override`:
// a suíte SEMPRE roda contra a stack local do Supabase, nunca contra a nuvem. Antes desta
// separação os testes escreviam no mesmo banco que vai receber usuários reais — foi assim que
// ele acumulou 17 mil negócios de lixo, e é o tipo de acidente que só precisa acontecer uma vez.
loadEnv({ path: '.env.local' })
loadEnv({ path: '.env.test', override: true })

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // 'server-only' é um marcador de bundler (Next.js webpack/turbopack); fora desse
      // bundler (aqui, Vite/Vitest) ele sempre resolve para a variante que lança erro,
      // já que a condição de export 'react-server' nunca é setada. Os testes de
      // integração importam módulos de servidor de verdade (não passam por RSC), então
      // apontamos para o shim vazio que o próprio pacote expõe para esse cenário.
      'server-only': path.resolve(__dirname, 'node_modules/server-only/empty.js'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    globalSetup: ['./tests/global-setup.ts'],
    globals: true,
    include: ['tests/**/*.test.{ts,tsx}'],
    // 5000ms (o padrão do Vitest) é curto demais para esta suíte: os testes de integração falam
    // com um Postgres REAL na nuvem pela rede, e a suíte roda 192 arquivos em paralelo. Testes
    // sem nenhum problema de lógica estouravam o padrão de forma intermitente, em arquivos
    // diferentes a cada rodada — ruído que escondia falhas de verdade. Timeouts explícitos e
    // maiores continuam sendo declarados caso a caso onde o teste é reconhecidamente pesado.
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
})
