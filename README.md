# CRM Comercial EasyFunnel

CRM SaaS multi-tenant (Next.js 16 App Router + TypeScript + Tailwind v4 + shadcn/ui + Supabase).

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

### Convite por e-mail: SMTP customizado (configurado em 2026-09-07)

O convite de membro (`inviteMemberWithClient`) chama `auth.admin.inviteUserByEmail`. Sem SMTP
customizado, isso usa o serviço de e-mail **embutido** do Supabase, que **recusa entregar para
qualquer endereço que não seja da equipe do projeto** e devolve `400: Email address "..." is
invalid` — mensagem enganosa, porque o endereço não tem defeito nenhum. Ele também é limitado a
2 e-mails/hora e a própria documentação diz que não serve para produção.

O projeto na nuvem já tem SMTP próprio configurado (Authentication → Emails → SMTP Settings):
**Resend**, domínio de envio `crm.easyfunnel.com.br` (verificado, SPF e DKIM publicados via
Cloudflare), host `smtp.resend.com:587`, usuário `resend`, senha = API key do Resend, remetente
`no-reply@crm.easyfunnel.com.br`. Um projeto novo precisa refazer esse passo.

**A allowlist de redirect.** `invitations.ts` passa
`redirectTo: ${NEXT_PUBLIC_SITE_URL}/invite/<token>`, e o Supabase **descarta silenciosamente**
qualquer `redirectTo` que não case com a allowlist, substituindo pelo **Site URL** — sem erro nem
aviso em lugar nenhum. Em Authentication → URL Configuration:

- **Site URL** = `https://crm-easyfunnel.vercel.app` (é só o fallback; não aceita curinga)
- **Redirect URLs** = `https://crm-easyfunnel.vercel.app/**` (o curinga é obrigatório: o token do
  convite varia a cada convite e a comparação é feita sobre a URL inteira; `*` sozinho não
  atravessa a barra)

Para conferir sem enviar e-mail, `POST /auth/v1/admin/generate_link` devolve a URL final: se o
`redirect_to` que volta não é o que você mandou, é a allowlist recusando.

> **Ao testar isso pela API crua, `redirect_to` é campo de PRIMEIRO NÍVEL do corpo**, não vai
> dentro de `options` — `options.redirectTo` é a forma do cliente JS, que a biblioteca traduz. O
> GoTrue ignora um `redirect_to` aninhado em silêncio e usa o Site URL, produzindo exatamente o
> mesmo sintoma de uma allowlist mal configurada. Isso já custou um diagnóstico errado aqui: a
> configuração estava certa e o teste é que estava malformado. Antes de culpar a allowlist, mande
> um destino sabidamente proibido e compare: se os dois voltam iguais, é o teste.

Nada disso **afeta a suíte de testes**: a stack local inclui o Mailpit
(`http://127.0.0.1:54324`), que aceita qualquer destinatário e captura o e-mail sem enviar nada
para fora. `tests/integration/invitations.test.ts` passa localmente.

**Débito conhecido:** os templates de e-mail ainda são os padrões do Supabase, em inglês
("You've been invited"). Combinado com um subdomínio de envio recém-criado (reputação zero), o
Gmail classifica como spam. Traduzir e aplicar a identidade EasyFunnel em Authentication →
Emails → Templates está pendente.

### Aplicando migrations novas ao projeto na nuvem

Migrations em `supabase/migrations/` são a fonte da verdade do schema, e valem para os dois bancos:
a stack local as aplica **do zero** a cada `supabase start`/`db reset` (é assim que se verifica que
o conjunto de migrations constrói um banco íntegro sozinho, sem depender de estado acumulado). Para
aplicar uma migration nova ao projeto na nuvem, use a ferramenta `apply_migration` do MCP do
Supabase, ou linke o projeto via CLI (`npx supabase link --project-ref <ref>` seguido de
`npx supabase db push`) se preferir a linha de comando. Depois de aplicar, regenere os tipos:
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
  de mensagens realista trocado entre o time demo e esses contatos/leads;
- 4 automações, gravadas no formato de lista de passos (`automations.steps`, Fase 9.1) — uma delas
  ("Lead sem resposta → espera 2 dias e cobra retorno") usa um passo `wait`, para o ambiente de
  demonstração exercitar a retomada do motor (ver seção "Automações: formato de passos" abaixo).

O seed é idempotente: se a organização demo já existir (mesmo `slug`), ele não duplica dados — só retorna o `id` existente.

**`npm run seed` escreve na NUVEM** (mesmo motivo do aviso em "Aplicando migrations novas ao
projeto na nuvem" acima: `.env.local` aponta para produção). Para rodar/validar o seed contra a
stack local, use:
```
npm run seed:local
```
Igual ao `migrate:steps:local`/`migrate:steps:prod` abaixo, o script imprime a URL alvo antes de
escrever e recusa rodar contra uma URL que não seja `localhost`/`127.0.0.1` a menos que
`CONFIRMO_PRODUCAO=1` esteja definido no ambiente — proteção contra rodar sem querer contra
produção, não uma trava contra rodar de propósito (o seed é idempotente, então recriar a org demo
em produção continua sendo uma operação legítima quando intencional).

### Automações: formato de passos (`steps`), `automation_enrollments` e o que ainda existe do grafo

Desde a Fase 9.1 a automação é gravada em duas colunas na tabela `automations`:
- **`steps`** (`jsonb`) — lista ordenada de passos (ações, `if_else`, e o novo `wait`) que o motor
  (`src/server/automation-enrollments.ts`) de fato executa. É a fonte da verdade.
- **`graph`** (`jsonb`, ainda `not null`) — o formato em grafo da Fase 6, que o editor visual atual
  (`/automations/new`, `@xyflow/react`) ainda lê e grava. **Continua existindo** e não é removido
  nesta fase — só sai do schema numa fase futura, quando o editor for trocado (Fase 9.2). Toda
  escrita de automação pela UI (`createAutomationWithClient`/`updateAutomationWithClient` em
  `src/server/automations.ts`) converte `graph` → `steps` automaticamente via `graphToSteps`
  (`src/lib/automations/graph-to-steps.ts`), então as duas colunas nunca ficam fora de sincronia
  para automações criadas pela UI.
- `graph_legacy` guarda uma cópia do `graph` original no momento em que a coluna `steps` nasceu —
  backup manual, já que o plano Supabase é o Free (sem PITR/snapshot).

O motor de execução por passos introduz `automation_enrollments` (uma linha por registro inscrito
numa automação — sabe em que passo está e, se estiver esperando, quando retomar via `resume_at`) e
`automation_step_runs` (histórico por passo de cada inscrição). Antes desta fase, o motor rodava o
fluxo inteiro de uma vez; agora ele pode parar numa espera (`status = 'waiting'`) e retomar depois,
via o mesmo cron/tick que já existia.

**Automações já existentes** (criadas antes da Fase 9.1, só com `graph` preenchido e `steps` nulo)
são convertidas com:
```
npm run migrate:steps:local   # contra a stack local
npm run migrate:steps:prod    # contra a nuvem (.env.local) — exige CONFIRMO_PRODUCAO=1
```
(`scripts/migrate-graph-to-steps.ts`; idempotente — só converte quem ainda tem `steps is null`).

**Nada disso está em produção ainda.** Nem as 3 migrations de schema desta fase
(`20260911090000_automations_steps_e_calendar_status.sql`,
`20260911091000_automation_enrollments.sql`, `20260911092000_automation_claim_enrollments.sql`)
nem o script de migração de dados foram aplicados ao projeto na nuvem — conferido via
`list_migrations` do MCP do Supabase, cuja última migration aplicada é
`20260910145630_automation_cron_custom_domain`. Aplicar as três migrations de schema (mesmo
processo de sempre, ver "Aplicando migrations novas ao projeto na nuvem") é pré-requisito para
rodar `npm run migrate:steps:prod` — sem `steps`/`automation_enrollments` no schema, o script não
tem onde escrever.

#### Ordem OBRIGATÓRIA de deploy da Fase 9.1 — JÁ EXECUTADA em 2026-09-10

> **Este deploy já foi feito.** As 3 migrations estão aplicadas na nuvem, o código está em
> produção (`crm.easyfunnel.com.br`) e as 3 automações reais foram convertidas para `steps`
> (0 recusadas), com `graph_legacy` intacto. O roteiro abaixo fica como registro do que foi
> feito e como modelo para deploys futuros que misturem migration e código.

A ordem não é preferência: inverter os passos 1 e 3 derruba as automações em produção. O código
novo grava a coluna `steps` em todo salvamento; num banco que ainda não tem a coluna, TODO
salvamento de automação falha com `column "steps" does not exist`.

1. **Aplicar as 3 migrations na nuvem, nesta ordem:**
   `20260911090000_automations_steps_e_calendar_status.sql` →
   `20260911091000_automation_enrollments.sql` →
   `20260911092000_automation_claim_enrollments.sql`
   (processo de sempre, ver "Aplicando migrations novas ao projeto na nuvem").
2. **Conferir que `graph_legacy` ficou preenchido em TODAS as linhas** antes de seguir — é o
   único backup do formato antigo:
   `select count(*) from automations where graph_legacy is null;` tem que devolver `0`.
   Se não devolver, PARE: o backfill da migration não alcançou alguma linha.
3. **Só então o deploy do código.** Nunca antes do passo 1.
4. **Ensaio do conversor** (sem `CONFIRMO_PRODUCAO`, que é o modo que só imprime o que faria):
   confere automação por automação antes de qualquer escrita.
5. **`npm run migrate:steps:prod`** (exige `CONFIRMO_PRODUCAO=1`), que converte as automações
   antigas — idempotente, só toca quem ainda tem `steps is null`.

**Resultado real (2026-09-10):** as **3 automações reais converteram com todas as ações
preservadas** — conferido comparando o conjunto de ações do grafo com o da lista, uma a uma.
As 2 automações chamadas "teste" (só gatilho, sem nenhuma ação) foram apagadas antes do deploy,
com consentimento: em lista vazia o script recusa a conversão, comportamento correto e esperado,
não falha — numa operação sem volta, gravar uma automação vazia é pior do que recusá-la.
**Nenhuma automação de produção foi rejeitada por estrutura** (aninhamento, saída múltipla etc.).

**Pegadinha do deploy do código:** `npx vercel --prod --yes` sozinho falha com `Not authorized`
neste projeto, mesmo com a CLI autenticada e o `.vercel/project.json` correto. O comando que
funciona é `npx vercel --prod --yes --scope vinibertoni`.

## Deploy

### Automações: agendamento do cron (`pg_cron` + `pg_net`)

A migration `20260901011500_automation_cron.sql` agenda um job `pg_cron`
(`automation-tick`, a cada minuto) que chama `POST /api/automations/tick` via
`pg_net`. A migration corrente é
`20260907050000_automation_cron_vault_secret_literal_url.sql`, que lê o
secret do header `x-automation-secret` do **Supabase Vault**
(`vault.decrypted_secrets`), nunca de um GUC legível em texto plano.

> **Não siga instruções antigas que mandem rodar `alter database postgres set
> app.settings.automation_tick_url = ...`.** Isso exige superusuário e o
> Supabase gerenciado responde `42501: permission denied to set parameter` —
> não funciona nem pelo MCP nem pelo SQL Editor. A migration
> `20260902110500_automation_cron_vault_secret.sql`, que dependia desse GUC,
> nunca poderia ser completada como estava escrita, e foi substituída pela
> `20260907050000`, que traz a URL literal no corpo do job. A URL não é
> segredo: é um endpoint público protegido pelo header, que a própria rota
> valida devolvendo 401.

**Único passo manual por projeto**, rodado uma vez contra o Supabase de
produção (via `execute_sql` do MCP ou pelo SQL Editor):

```sql
select vault.create_secret(
  '<mesmo valor de AUTOMATION_CRON_SECRET no ambiente de produção>',
  'automation_tick_secret',
  'Secret do header x-automation-secret usado por pg_cron para chamar POST /api/automations/tick'
);
```

A migration só agenda o job **onde esse secret existe**. É de propósito: sem
essa guarda, toda stack local (`supabase start`) passaria a bater na URL de
produção a cada minuto. Em dev o job simplesmente não é criado.

Para trocar o domínio depois, reaplique a migration com a URL nova — o mesmo
`jobname` atualiza o job existente em vez de duplicá-lo.

**Duas armadilhas que só apareceram no primeiro deploy real**, ambas já
corrigidas mas que voltam a morder em qualquer ambiente novo:

1. **O middleware interceptava a rota do cron.** `pg_net` não manda cookie de
   sessão, então o middleware redirecionava com 307 para `/login` mesmo com o
   secret correto, e as automações ficavam silenciosamente mortas. Por isso
   `api/automations` está excluída no `matcher` do `middleware.ts` — e não
   apenas em `PUBLIC_PATHS`.
2. **Diagnóstico.** O resultado de cada tick fica em `net._http_response`
   (status HTTP real) e em `cron.job_run_details`. Um tick saudável é ~1s;
   se estiver em dezenas de segundos, quase sempre é volume de dados de teste
   acumulado, não lentidão do motor.

### Endurecimento de Auth antes de expor a usuários reais

O primeiro deploy em produção foi feito em 2026-09-07
(`https://crm-easyfunnel.vercel.app`). O que ainda depende de configuração no
dashboard, e por quê:

- **Rate limit de Auth.** Durante o desenvolvimento, o limite de
  `/auth/v1/token` (endpoint de `signInWithPassword`) foi **elevado** para
  viabilizar a suíte de integração, que autenticava dezenas de usuários reais
  por rodada. A suíte hoje roda contra a stack local e não depende mais disso,
  então o limite elevado só serve para facilitar força bruta contra
  credenciais de cliente: **devolva ao padrão** (30 por 5 minutos por IP) em
  Authentication → Rate Limits.
- **Proteção contra senha vazada.** Ative "Prevent use of leaked passwords" no
  provedor Email (Authentication → Sign In / Providers). Checa a senha
  escolhida contra o HaveIBeenPwned no cadastro. Num SaaS multi-tenant o vetor
  real quase nunca é o código — é o cliente reusando senha vazada em outro
  serviço.
- **MFA** para papéis administrativos. Esperado num SaaS multi-tenant, não
  exercitado pelo desenvolvimento local.

### Backup: o plano Free não tem nenhum

O plano Free do Supabase **não faz backup automático**. Não existe
point-in-time recovery, não existe snapshot diário, não existe desfazer. O
risco não é indisponibilidade — é perda irreversível de dado de cliente. Antes
de qualquer usuário real com dado que importe, ou o projeto sobe para o plano
Pro, ou existe um `pg_dump` periódico rodando para fora do Supabase. Hoje não
há nem um nem outro; é uma decisão consciente, não um esquecimento.
