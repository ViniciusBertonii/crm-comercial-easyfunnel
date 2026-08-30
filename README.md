# CRM Comercial EasyFunnel

CRM SaaS multi-tenant (Next.js 15 App Router + TypeScript + Tailwind v4 + shadcn/ui + Supabase).

## Pré-requisitos

- **Node.js** e **npm** (versão compatível com Next.js 16 / React 19).
- **Docker Desktop** rodando — o Supabase local (Postgres + Auth) sobe em containers.
- **Supabase CLI** — não precisa instalar globalmente, o projeto já usa `npx supabase`. Para conferir que está disponível:
  ```
  npx supabase --version
  ```
  Se preferir instalar globalmente, veja https://supabase.com/docs/guides/local-development/cli/getting-started.

## Setup

1. Instalar dependências:
   ```
   npm install
   ```
2. Copiar o arquivo de variáveis de ambiente de exemplo:
   ```
   cp .env.local.example .env.local
   ```
   `.env.local.example` documenta as variáveis esperadas:
   - `NEXT_PUBLIC_SUPABASE_URL` — URL da API do Supabase local.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — chave pública (anon) do Supabase local.
   - `SUPABASE_SERVICE_ROLE_KEY` — chave de service role (uso só em server-side: admin client, seed). **Nunca** expor no client.
   - `NEXT_PUBLIC_SITE_URL` — URL base do app (ex.: `http://localhost:3000`), usada em links gerados pelo servidor (ex.: convites).
3. Subir o Postgres/Auth local via Docker:
   ```
   npx supabase start
   ```
   Ao final, o comando imprime `API URL`, `anon key` e `service_role key` — copie esses valores para `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` em `.env.local`.

## Rodando o app

```
npm run dev
```

App disponível em `http://localhost:3000`.

## Testes

- **Unitários + integração** (Vitest — os testes de integração usam o Supabase local de verdade, definido em `.env.local`):
  ```
  npm run test
  ```
- **End-to-end** (Playwright, sobe o app via `npm run dev` automaticamente):
  ```
  npm run test:e2e
  ```

> **Importante:** os testes de integração escrevem dados reais no Postgres local e não são idempotentes entre execuções (alguns assumem banco limpo). Antes de rodar `npm run test` de novo depois de uma execução anterior, resete o banco local:
> ```
> npx supabase db reset
> ```
> Isso reaplica todas as migrations em `supabase/migrations/` do zero.

## Seed de demonstração

```
npm run seed
```

Popula (via `scripts/seed.ts` + `.env.local`, usando a service role key):
- uma organização de demonstração ("Steel Fit Academias");
- 5 usuários demo com papéis distintos (`admin`, `gestor`, `vendedor`) e memberships correspondentes;
- um pipeline de vendas ("Vendas") com 8 etapas padrão (Novo Lead → Fechado ganho/perdido).

O seed é idempotente: se a organização demo já existir (mesmo `slug`), ele não duplica dados — só retorna o `id` existente.
