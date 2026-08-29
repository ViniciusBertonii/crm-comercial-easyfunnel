# Fase 0 — Fundação do CRM EasyFunnel

Status: aprovado para plano de implementação
Data: 2026-08-29

## Contexto

Este é o primeiro de 9 sub-projetos que compõem a construção do CRM Comercial
EasyFunnel (ver prompt mestre original do usuário). O CRM é um produto SaaS
multi-tenant que, no futuro, poderá se conectar ao orquestrador EasyFunnel
(hoje responsável por estruturar CRMs dentro do GoHighLevel via Claude Code),
podendo eventualmente substituir o GHL nesse fluxo. Essa visão não exige
nenhuma integração concreta agora, mas orienta duas decisões: o modelo de
dados deve ser limpo/desacoplado (fácil de expor via API/webhooks depois) e a
identidade visual deve seguir a marca EasyFunnel já existente.

Esta fase constrói o alicerce técnico e visual sobre o qual as 8 fases
seguintes (Núcleo CRM, Pipeline & Negócios, Tarefas/Agenda, Home, Conversas,
Automações, Relatórios, Polimento) serão implementadas. Nenhuma funcionalidade
de negócio (leads, contatos, negócios etc.) é construída nesta fase — apenas
a infraestrutura, autenticação, modelo multi-tenant, design system e shell de
navegação vazio.

Diretório do projeto: `c:\Projetos do Claude\CRM Comercial EasyFunnel`
(vazio antes desta fase; repositório git inicializado nesta fase).

## Decisões já validadas com o usuário

- Stack: Next.js (App Router, TypeScript) + Supabase (Postgres, Auth,
  Storage, Realtime). Deploy alvo: Vercel.
- Multi-tenant: uma única instância Supabase, isolamento por organização via
  Row Level Security (RLS) no Postgres.
- Identidade visual: seguir a marca EasyFunnel existente (ver seção "Design
  system" abaixo), não criar uma direção visual nova.
- Autenticação: e-mail/senha + Google OAuth via Supabase Auth.
- Onboarding de conta: signup self-service — qualquer pessoa cria conta,
  vira automaticamente admin de uma nova organização, convida o time depois.

## Escopo desta fase

### 1. Setup do projeto

- Next.js 15 (App Router) + TypeScript, ESLint, Tailwind CSS.
- shadcn/ui como base de componentes primitivos (button, input, dialog,
  dropdown, table, etc.), customizados com os tokens de design abaixo — não
  usado "como veio", mas como fundação para os componentes do design system
  do CRM.
- Projeto Supabase (via MCP `supabase` disponível na sessão): criar projeto,
  configurar Auth (e-mail/senha + Google OAuth), gerar tipos TypeScript do
  schema (`generate_typescript_types`).
- Estrutura de pastas Next.js App Router: rotas autenticadas sob um grupo
  `(app)`, rotas públicas de auth sob `(auth)`.
- Variáveis de ambiente: `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`, chave de serviço apenas em server actions/
  route handlers que precisem bypassar RLS (uso mínimo, documentado quando
  ocorrer).

### 2. Modelo de dados multi-tenant

Tabelas desta fase (schema mínimo — campos de negócio detalhados virão nas
fases seguintes):

- `organizations`: `id`, `name`, `slug`, `created_at`.
- `profiles`: espelha `auth.users` (`id` = `auth.users.id`), `full_name`,
  `avatar_url`, `email`.
- `memberships`: `id`, `organization_id`, `user_id`, `role` (enum:
  `admin`, `gestor`, `vendedor`, `sdr`, `visualizador` — conforme seção 39
  do prompt mestre), `created_at`. Um usuário pode pertencer a múltiplas
  organizações (múltiplos memberships), mas opera em uma organização ativa
  por vez (guardada em contexto de sessão/cliente, não no banco).
- `invitations`: `id`, `organization_id`, `email`, `role`, `token`,
  `status` (`pending`/`accepted`/`expired`), `invited_by`, `created_at`,
  `expires_at`.

Regra de RLS: toda tabela de negócio criada a partir da Fase 1 em diante
carrega `organization_id` e só é visível/editável por usuários com
`membership` ativo naquela organização. Esta fase estabelece o padrão de
policy (função helper `auth.user_organization_ids()` ou equivalente) que as
fases seguintes reutilizam — não há tabelas de negócio (contacts, deals
etc.) nesta fase, apenas o padrão e a infraestrutura de teste que comprova
o isolamento.

Critério não-negociável: um usuário da organização A nunca deve conseguir
ler, listar ou modificar uma linha pertencente à organização B, em nenhuma
tabela, mesmo via chamadas diretas à API do Supabase (não apenas pela UI).

### 3. Autenticação e onboarding de conta

Fluxo:

1. Usuário acessa `/signup`, cria conta (e-mail/senha ou Google OAuth).
2. Sistema cria `profiles` (trigger a partir de `auth.users` ou lógica no
   callback pós-signup).
3. Sistema cria uma `organization` nova e um `membership` com `role=admin`
   para esse usuário — a organização nasce vazia, com nome provisório
   editável no onboarding.
4. Onboarding leve (pulável a qualquer momento, conforme seção 61 do prompt
   mestre): nome da empresa → criar primeiro pipeline (com etapas padrão
   sugeridas, mas editáveis) → convidar equipe (opcional). Concluído ou
   pulado, usuário cai na Home (vazia nesta fase, populada na Fase 4).
5. Login subsequente: `/login`, redireciona para a última organização ativa
   (ou seletor de organização, se o usuário pertencer a mais de uma).

Convite de membro: admin gera convite por e-mail (`invitations`); pessoa
convidada recebe link com token, aceita, cria conta se ainda não tiver, e
ganha `membership` na organização com o `role` definido no convite.

Fora de escopo nesta fase: recuperação de senha customizada (usar fluxo
padrão do Supabase Auth), 2FA, SSO corporativo.

### 4. Design system (fundação visual)

Tokens extraídos do site de produção do EasyFunnel (www.easyfunnel.com.br),
via inspeção do CSS publicado — não são uma estimativa, são os valores reais
em uso pela marca:

**Cor de destaque (teal):**
`50 #edf5f3` · `100 #d6e8e4` · `200 #a9cfc9` · `500 #12867c` ·
`600 #0f766e` (base/accent principal) · `700 #0c5f58` (hover) ·
`800 #0a4f49` (press/active)

**Neutros (cinza levemente esverdeado):**
`0 #ffffff` · `25 #fafbfa` · `50 #f6f7f6` · `100 #edefee` · `200 #dce1e0` ·
`300 #c3cac8` · `400 #98a1a0` · `500 #6e7877` · `600 #5b6568` ·
`700 #3c4446` · `800 #242a2c` · `900 #14181a` · `950 #0e1113`

**Semânticas:**
- Sucesso (verde): `50 #e9f5ee` · `600 #157f4c` · `700 #11623b`
- Erro (vermelho): `50 #fdecea` · `600 #b42318` · `700 #8f1c13`
- Alerta (âmbar): `50 #fdf3e3` · `600 #b45309` · `700 #8f4107`

**Superfície escura de destaque** (uso pontual, não é um dark mode completo):
fundo `#031c18`, glow/acento menta `#62f5c8` em opacidades baixas — reservado
para elementos que quiserem comunicar "operação ao vivo" (ex.: indicador de
atividade em tempo real), não para telas inteiras.

**Tipografia:** Manrope (UI geral) e JetBrains Mono (valores monetários,
IDs, timestamps, contadores — reforça leitura de precisão/dados em uma
ferramenta operacional).

**Raio de borda:** `sm 4px` · `md 8px` · `lg 9px` · `xl 10px` · `pill 999px`.

Esses valores são implementados como variáveis CSS (`--accent`, `--gray-*`,
`--radius-*` etc.) e mapeados na config do Tailwind, para que todo
componente shadcn/ui customizado e todo componente novo do CRM consuma os
mesmos tokens (consistência exigida na seção 64 do prompt mestre). Dark mode
completo da aplicação fica fora de escopo nesta fase.

### 5. Shell de navegação

- Sidebar recolhível com os itens fixos da seção 4 do prompt mestre:
  Início, Leads, Contatos, Empresas, Negócios, Pipeline, Tarefas, Agenda,
  Conversas, Relatórios, Automações, Produtos, Configurações. Indica
  visualmente a seção ativa. Configurações fica visualmente separada do
  restante (rodapé da sidebar), conforme seção 58.
- Header global: busca global (input funcional na UI, mas sem resultados
  reais ainda — infraestrutura de busca por entidade entra junto com cada
  módulo nas fases seguintes), botão "Criar" (menu com as opções da seção
  60, cada uma abrindo um placeholder até a fase da entidade correspondente
  ser implementada), ícone de notificações (painel vazio com empty state),
  avatar/perfil com menu (dados da conta, trocar organização, sair).
- Command palette (⌘K / Ctrl+K): nesta fase, cobre apenas navegação entre
  as seções fixas da sidebar. Ações de criação por entidade (`criar lead`,
  `criar negócio` etc.) são adicionadas incrementalmente em cada fase.
- Página Home: shell vazio com empty state ("Sua central de trabalho vai
  aparecer aqui") — o conteúdo real (tarefas, negócios em risco, agenda) é
  da Fase 4.
- Responsividade: sidebar colapsa em ícone-apenas ou vira menu em telas
  estreitas; prioridade é desktop (seção 56 do prompt mestre), mas o shell
  não pode quebrar em mobile.

### 6. Dados de demonstração (seed)

Script de seed (executável via Supabase MCP ou script Node) que cria:

- Uma organização de exemplo ("Empresa Demo" ou nome mais realista a
  definir na implementação).
- 4-5 usuários/vendedores com nomes, e-mails e papéis realistas (admin,
  gestor, 2-3 vendedores) — nunca "Usuário Teste" (seção 63).
- Um pipeline padrão de vendas com etapas: Novo Lead → Contato realizado →
  Qualificado → Reunião agendada → Proposta enviada → Negociação →
  Fechado ganho / Fechado perdido (seção 13).

Este seed é a base que as fases seguintes vão estender com leads, contatos,
negócios etc. Nesta fase, ele apenas prova que o modelo multi-tenant e o
onboarding funcionam de ponta a ponta.

### 7. Testes

- Testes de RLS: para cada policy criada, um teste que confirma que um
  usuário da organização A recebe conjunto vazio (ou erro de permissão) ao
  tentar ler/escrever dados da organização B — via chamada direta ao
  Supabase, não só pela UI.
- Testes do fluxo de signup → criação de organização → membership admin.
- Testes do fluxo de convite → aceite → membership com role correto.
- TDD (seguindo o skill `superpowers:test-driven-development`) para toda
  lógica de negócio (criação de organização, aceite de convite, resolução
  de policies), não apenas para os testes de RLS.

## Fora de escopo (explicitamente adiado para fases futuras)

- Qualquer entidade de negócio: leads, contatos, empresas, negócios,
  tarefas, produtos, propostas, automações, relatórios.
- Conteúdo real da Home (Fase 4), Conversas (Fase 5), Automações (Fase 6),
  Relatórios (Fase 7).
- Sistema de permissões granular por ação/campo (Fase 0 estabelece os
  `role`s e o isolamento por organização; controle fino de o que cada role
  pode fazer em cada tela é refinado quando os módulos existirem).
- Dark mode completo da aplicação.
- Qualquer integração com o orquestrador EasyFunnel/GHL.

## Critérios de conclusão da fase

- Usuário consegue criar conta, criar organização automaticamente, ver
  onboarding, criar um pipeline, convidar um membro, e o membro convidado
  consegue aceitar e entrar na organização com o role correto.
- Dois usuários de organizações diferentes nunca veem dados um do outro
  (comprovado por teste automatizado, não só inspeção manual).
- Shell de navegação (sidebar, header, command palette básico) está
  presente e funcional em todas as rotas autenticadas, usando os tokens de
  design extraídos da marca EasyFunnel.
- Seed de demonstração roda de ponta a ponta e popula uma organização
  navegável.
