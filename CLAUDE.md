@AGENTS.md

# EasyFunnel CRM

CRM SaaS multi-tenant. Setup, execução, testes e seed estão documentados no
[README.md](README.md) — não repita isso aqui, leia lá.

## Contexto do produto

Este projeto é uma evolução do produto EasyFunnel existente (hoje focado em
estruturar CRMs dentro do GoHighLevel via Claude Code). A visão de longo
prazo é que este CRM eventualmente se conecte ao orquestrador EasyFunnel e
possa substituir o GHL nesse fluxo — isso não exige integração concreta
agora, mas é a razão por trás de duas decisões de arquitetura: o modelo de
dados fica limpo/desacoplado (fácil de expor via API/webhooks depois) e a
identidade visual segue a marca EasyFunnel real, não uma aproximação.

O projeto está decomposto em 9 fases sequenciais, cada uma com seu próprio
ciclo spec → plano → implementação: Fase 0 Fundação (concluída) → Fase 1
Núcleo CRM (concluída) → Fase 2 Pipeline & Negócios (concluída) → Fase 3
Tarefas/Agenda (concluída) → Fase 4 Home (concluída) → Fase 5 Conversas
(concluída) → Fase 6 Automações (concluída) → Fase 7 Relatórios (concluída) →
**Fase 8 Polimento (próxima)**. Nenhuma fase futura deve reimplementar o que
a fase atual já resolveu — a infraestrutura abaixo é a fundação para todas elas.

## Multi-tenant: RLS é o único mecanismo de isolamento

Toda tabela de negócio carrega `organization_id` e só é visível/editável via
Row Level Security do Postgres — nunca por checagem em código de aplicação.
Não existem policies de `INSERT` diretas em `organizations`, `memberships`
ou `invitations`: toda escrita nessas tabelas passa por função `SECURITY
DEFINER` (RPC). Critério não-negociável: um usuário da organização A nunca
pode ler, listar ou modificar uma linha da organização B, em nenhuma tabela,
mesmo via chamada direta à API do Supabase — não só pela UI.

**Testando isolamento multi-tenant:** sempre com dois usuários reais logados
em duas organizações reais (nunca "usuário real vs. usuário sem
organização", que é um teste mais fraco), e sempre contra o Supabase local
de verdade — nunca mockando o cliente Supabase para esse tipo de teste.

**Gotcha de teste (jsdom):** dois clientes Supabase reais logados no mesmo
arquivo de teste colidem via `localStorage` compartilhado a menos que cada
um seja construído com
`{ auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }`.

## Server Actions: contrato de retorno, nunca `throw`

Toda Server Action retorna `ActionResult<T>` — `{ ok: true, data: T }` ou
`{ ok: false, message: string }` — e o componente que a chama verifica
`result.ok`, nunca `try/catch` em volta da chamada. Motivo: o Next.js redige
mensagens de erro de Server Action em build de produção (troca por mensagem
genérica em inglês + digest), então qualquer `throw new Error('mensagem em
português')` vira inútil em produção.

## `'use server'` não pode dividir arquivo com outras exportações

Se um arquivo tem uma função com `'use server'` inline **e** outras
exportações não-action, e esse arquivo é importado por um Client Component,
o build do Next.js falha ("It is not allowed to define inline 'use server'
annotated Server Actions in Client Components") — erro que `tsc --noEmit`
não pega, só `npm run build`. Padrão obrigatório: separar em dois arquivos —
`nome.ts` com as funções puras testáveis (`algoWithClient(supabase, ...)`,
sem `'use server'`) e `nome.actions.ts` com `'use server'` como diretiva de
arquivo no topo, exportando **só** as Server Actions async que chamam as
funções puras. Ver `src/server/organizations.ts`/`organizations.actions.ts`,
`pipelines.ts`/`pipelines.actions.ts`, `invitations.ts`/`invitations.actions.ts`
como referência.

## Design system: tokens reais da marca, não estimativa

Cores, tipografia (Manrope + JetBrains Mono) e raios de borda vêm da
inspeção do CSS publicado em www.easyfunnel.com.br — estão em
`src/app/globals.css` (`@theme inline`). Qualquer componente novo consome
esses tokens; não introduza cores ou espaçamentos ad-hoc.

shadcn/ui usa Radix como base explicitamente (`--base radix`), não o
"base-nova"/`@base-ui/react` que vem por padrão em instalações mais
recentes do shadcn CLI.

## Antes de rodar a suíte de testes

Desde 2026-08-31 o projeto usa Supabase na nuvem (sem Docker/Postgres
local — ver README). `npm run test` roda testes de integração que
escrevem organizações/usuários reais nesse projeto e não são
idempotentes; como não é seguro resetar um projeto na nuvem com dados
reais, cada rodada acumula dados de teste (detalhe completo e
alternativas no README).
