# CRM Comercial EasyFunnel

CRM SaaS multi-tenant (Next.js 15 App Router + TypeScript + Tailwind v4 + shadcn/ui + Supabase).

## Pré-requisitos

- **Node.js** e **npm** (versão compatível com Next.js 16 / React 19).
- **Um projeto Supabase na nuvem**, usado pelo `npm run dev` (projeto `crm-comercial-easyfunnel`,
  região `sa-east-1`, organização "EasyFunnel"). Acesso via
  [dashboard](https://supabase.com/dashboard) ou pelo MCP do Supabase.
- **Um runtime de container** (Docker/Colima) para a **suíte de testes**, que roda contra uma stack
  Supabase local — ver [Testes](#testes). Desenvolvimento usa a nuvem; teste usa o local. Os dois
  não se misturam, de propósito.
- **Supabase CLI** — não precisa instalar globalmente, o projeto já usa `npx supabase`. Usado para
  subir a stack local (`supabase start`), aplicar migrations e gerar tipos. Para conferir:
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

Consequência prática: **convidar alguém de fora não funciona no projeto da nuvem** — é
pré-requisito do primeiro deploy real configurar um provedor de SMTP (Resend, por exemplo) em
Authentication → Emails no dashboard.

Isso **não afeta a suíte de testes**: a stack local inclui o Mailpit
(`http://127.0.0.1:54324`), que aceita qualquer destinatário e captura o e-mail sem enviar nada
para fora. `tests/integration/invitations.test.ts` passa localmente.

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

A suíte roda contra uma **stack local do Supabase** (Docker), nunca contra a nuvem.

**Pré-requisito:** um runtime de container. Nesta máquina usamos [Colima](https://github.com/abiosoft/colima)
(mais leve que o Docker Desktop, sem app gráfico):

```
brew install colima docker
colima start --cpu 4 --memory 8 --disk 40
```

**Subir a stack local** (a primeira vez baixa as imagens e demora alguns minutos):

```
npx supabase start     # sobe Postgres + Auth + PostgREST e aplica TODAS as migrations do zero
npx supabase stop      # derruba
npx supabase db reset  # zera o banco e reaplica as migrations
```

- **Unitários + integração** (Vitest):
  ```
  npm run test
  ```
- **End-to-end** (Playwright, sobe o app via `npm run dev` automaticamente):
  ```
  npm run test:e2e
  ```

> **Por que local e não nuvem.** Até 2026-09-06 a suíte escrevia no mesmo projeto Supabase que vai
> receber usuários reais. Consequências acumuladas: 17 mil negócios e 5 mil organizações de lixo no
> banco, rate limit de auth estourando (a suíte fazia 121 logins por rodada contra um teto de 30 a
> cada 5 minutos), convites impossíveis de testar (o serviço de e-mail embutido só entrega para a
> equipe do projeto) e testes com timeout intermitente por latência de rede. Tudo isso desapareceu
> com a stack local: banco descartável, sem rate limit, com Mailpit capturando os e-mails
> (`http://127.0.0.1:54324`).
>
> `vitest.config.ts` carrega `.env.test` com `override`, então **a suíte sempre usa o banco local**,
> mesmo que `.env.local` aponte para a nuvem. `.env.test` é versionado de propósito: as chaves que o
> `supabase start` gera são fixas, idênticas em qualquer máquina, e só funcionam contra `127.0.0.1`.
>
> Os testes continuam **não sendo idempotentes** (cada rodada deixa dados para trás), mas isso deixou
> de importar: `npx supabase db reset` zera tudo em segundos, o que nunca foi seguro fazer na nuvem.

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
