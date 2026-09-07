# CRM Comercial EasyFunnel

CRM SaaS multi-tenant (Next.js 15 App Router + TypeScript + Tailwind v4 + shadcn/ui + Supabase).

## Pré-requisitos

- **Node.js** e **npm** (versão compatível com Next.js 16 / React 19).
- **Um projeto Supabase na nuvem** (não há mais Docker/Postgres local — o projeto usa o Supabase
  hospedado desde 2026-08-31, projeto `crm-comercial-easyfunnel`, região `sa-east-1`, organização
  "EasyFunnel"). Acesso via [dashboard](https://supabase.com/dashboard) ou pelo MCP do Supabase já
  conectado neste ambiente.
- **Supabase CLI** — não precisa instalar globalmente, o projeto já usa `npx supabase`. Usado hoje só
  para aplicar migrations novas (`npx supabase link` + `db push`) ou gerar tipos TypeScript. Para
  conferir que está disponível:
  ```
  npx supabase --version
  ```

## Setup

1. Instalar dependências:
   ```
   npm install
   ```
2. Copiar o arquivo de variáveis de ambiente de exemplo:
   ```
   cp .env.local.example .env.local
   ```
   `.env.local.example` documenta as variáveis esperadas — preencha com os valores do projeto na
   nuvem (Project Settings → API no dashboard do Supabase):
   - `NEXT_PUBLIC_SUPABASE_URL` — URL da API do projeto (`https://<ref>.supabase.co`).
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` — chave pública (anon) do projeto.
   - `SUPABASE_SERVICE_ROLE_KEY` — chave de service role (uso só em server-side: admin client, seed,
     testes de integração). **Nunca** expor no client nem commitar.
   - `NEXT_PUBLIC_SITE_URL` — URL base do app (ex.: `http://localhost:3000`), usada em links gerados
     pelo servidor (ex.: convites).

### Convite por e-mail exige SMTP próprio (pendência conhecida)

O convite de membro (`inviteMemberWithClient`) chama `auth.admin.inviteUserByEmail`, que usa o
serviço de e-mail **embutido** do Supabase enquanto não houver SMTP customizado. Esse serviço
**recusa entregar para qualquer endereço que não seja da equipe do projeto** e devolve
`400: Email address "..." is invalid` — mensagem enganosa, porque o endereço não tem defeito
nenhum. Além disso ele é limitado a 2 e-mails/hora e a própria documentação diz que não serve
para produção.

Consequência prática: **convidar alguém de fora não funciona hoje**, e
`tests/integration/invitations.test.ts` falha por isso — não por bug do produto. Configurar um
provedor de SMTP (Resend, por exemplo) em Authentication → Emails no dashboard resolve o teste e
é pré-requisito do primeiro deploy real.

### Aplicando migrations novas ao projeto na nuvem

Migrations em `supabase/migrations/` continuam sendo a fonte da verdade do schema, mas não há mais
`npx supabase db reset` local. Para aplicar uma migration nova ao projeto na nuvem, use a ferramenta
`apply_migration` do MCP do Supabase (é como as migrations desta fase foram aplicadas), ou linke o
projeto via CLI (`npx supabase link --project-ref <ref>` seguido de `npx supabase db push`) se
preferir o fluxo de linha de comando. Depois de aplicar, regenere os tipos:
```
npx supabase gen types typescript --project-id <ref> > src/types/database.types.ts
```

## Rodando o app

```
npm run dev
```

App disponível em `http://localhost:3000`.

**Fuso horário do servidor:** `next.config.ts` fixa `process.env.TZ = 'America/Sao_Paulo'` porque
a Home (Fase 4) calcula "hoje"/"esta semana"/"este mês" no servidor (`src/server/home.ts`), e o
produto ainda não tem conceito de fuso por organização/usuário. Se o processo Node do deploy
sobrescrever essa variável de ambiente antes do `next.config.ts` carregar, restaure-a — do
contrário a Home diverge de `/tasks`/`/calendar` perto da virada do dia em Brasília.

## Testes

- **Unitários + integração** (Vitest — os testes de integração usam o Supabase da nuvem de verdade, definido em `.env.local`):
  ```
  npm run test
  ```
- **End-to-end** (Playwright, sobe o app via `npm run dev` automaticamente):
  ```
  npm run test:e2e
  ```

> **Importante — mudou com a migração pra nuvem:** os testes de integração criam organizações e
> usuários reais no projeto Supabase configurado em `.env.local` e não são idempotentes (cada
> execução deixa dados novos para trás — nada é limpo automaticamente, e não é seguro rodar
> `npx supabase db reset` num projeto na nuvem com dados reais, porque apagaria tudo
> permanentemente). Rodar a suíte completa repetidamente vai acumular organizações/usuários de teste
> no projeto. Alternativas, do mais simples ao mais robusto:
> - aceitar o acúmulo (tudo bem no dia a dia de dev, mas limpe periodicamente pelo dashboard se
>   incomodar);
> - criar um **projeto Supabase separado só para testes** (via `create_project` no MCP ou pelo
>   dashboard) e apontar `.env.local` pra ele quando for rodar a suíte de integração.

## Seed de demonstração

```
npm run seed
```

Popula (via `scripts/seed.ts` + `.env.local`, usando a service role key):
- uma organização de demonstração ("Steel Fit Academias");
- 5 usuários demo com papéis distintos (`admin`, `gestor`, `vendedor`) e memberships correspondentes;
- um pipeline de vendas ("Vendas") com 8 etapas padrão (Novo Lead → Fechado ganho/perdido);
- 3 contatos e 2 leads demo, e 4 conversas (canais `whatsapp`, `email`, `instagram_dm`) com histórico
  de mensagens realista trocado entre o time demo e esses contatos/leads.

O seed é idempotente: se a organização demo já existir (mesmo `slug`), ele não duplica dados — só retorna o `id` existente.

## Deploy

### Automações: agendamento do cron (`pg_cron` + `pg_net`)

A migration `20260901011500_automation_cron.sql` agenda um job `pg_cron`
(`automation-tick`, a cada minuto) que chama `POST /api/automations/tick` via
`pg_net`. A migration `20260902110500_automation_cron_vault_secret.sql`
reponta esse job pra ler o secret do header `x-automation-secret` do
**Supabase Vault** (`vault.decrypted_secrets`) em vez de um GUC de banco
legível em texto plano — mas o job depende de duas configurações que só
existem depois do primeiro deploy real em produção. Até lá, o job roda a
cada minuto e falha silenciosamente (erro fica em `cron.job_run_details`,
sem afetar o resto do app) — comportamento esperado, não um bug.

Depois do primeiro deploy em produção, rode **uma vez** contra o projeto
Supabase (via `execute_sql`/`apply_migration` do MCP ou pelo SQL Editor do
dashboard):

```sql
alter database postgres set app.settings.automation_tick_url = 'https://<seu-dominio>/api/automations/tick';
select vault.create_secret(
  '<mesmo valor de AUTOMATION_CRON_SECRET no .env de produção>',
  'automation_tick_secret',
  'Secret do header x-automation-secret usado por pg_cron para chamar POST /api/automations/tick'
);
```

Depois, aplique `20260902110500_automation_cron_vault_secret.sql` (via MCP
`apply_migration`), se ainda não tiver sido aplicada. O secret vive só no
Vault — não existe (nem nunca precisa existir) um
`app.settings.automation_tick_secret` legível em texto plano.

### Antes do primeiro deploy em produção: revisar o rate limit de Auth

Durante o desenvolvimento, o rate limit de autenticação do Supabase
(`/auth/v1/token`, endpoint usado por `signInWithPassword`) precisou ser
**elevado** no dashboard do projeto para viabilizar a suíte de testes de
integração, que autentica dezenas de usuários reais a cada rodada. Esse
limite elevado não deve chegar a produção — antes do primeiro deploy real:

- **Baixe o rate limit de Auth de volta a um valor apertado** (o padrão do
  Supabase, ou mais restritivo, conforme o volume de login esperado). Um
  limite elevado em produção facilita força bruta contra credenciais de
  clientes reais.
- **Idealmente, use um projeto Supabase separado para os testes**, distinto
  do projeto de produção — assim o limite de produção pode ficar restritivo
  sem nunca voltar a estourar a suíte local/CI (ver seção de testes acima
  para o contexto de por que a suíte atual roda contra o projeto na nuvem
  em vez de um Postgres local).
- **Ative a proteção contra senha vazada** (leaked password protection) nas
  configurações de Auth do dashboard, que hoje pode estar desligada por não
  ter sido necessária em desenvolvimento.
- **Ative MFA** (multi-factor authentication) para os usuários da
  organização, especialmente para papéis administrativos — não é algo que
  o desenvolvimento local exercita, mas é esperado num SaaS multi-tenant em
  produção.
