# Fase 3 — Tarefas/Agenda

Status: aprovado para plano de implementação
Data: 2026-08-31

## Contexto

Este é o quarto de 9 sub-projetos que compõem a construção do CRM Comercial EasyFunnel (ver
`docs/PROMPT_MESTRE.md` — documento fonte de 92 seções com a visão de produto completa; todas as
referências "seção N" abaixo apontam para ele). A Fase 0 (Fundação) entregou multi-tenant via RLS e
autenticação/onboarding. A Fase 1 (Núcleo CRM) entregou Leads, Contatos, Empresas e a infraestrutura
compartilhada que esta fase reaproveita (timeline via `activity_log`). A Fase 2 (Pipeline & Negócios)
entregou Negócios e Pipelines/Kanban.

Esta fase constrói Tarefas, Central de Tarefas, Agenda e Atividades — módulos 16-19 do PROMPT
MESTRE. Atividades (seção 19) não tem fase própria no roadmap de 9 fases; entra aqui por ser um
conceito pequeno e diretamente acoplado à conclusão de tarefas.

## Escopo desta fase

### 1. Modelo de dados

Todas as tabelas novas carregam `organization_id` e seguem o padrão de RLS já estabelecido: policies
diretas de `insert`/`update`/`delete` restritas por `organization_id` (mesmo padrão de `deals`), com
trigger `security definer` dedicado para validar que toda FK para outra entidade organization-scoped
pertence à mesma organização do registro — lição da Fase 2 (a RLS sozinha só cobre o lado do próprio
registro, nunca o lado da FK).

- **`tasks`**: `id`, `organization_id`, `title`, `type` (enum `task_type`: `call`/`whatsapp`/`email`/
  `meeting`/`follow_up`/`general`/`other`), `owner_id` (FK `profiles`, responsável), `lead_id`/
  `contact_id`/`company_id`/`deal_id` (FKs opcionais, qualquer combinação — inclusive todas nulas,
  para uma tarefa "solta"), `due_date`, `due_time` (nullable — tarefa sem horário fica de fora da
  Agenda, mas aparece normalmente na Central de Tarefas), `priority` (enum `task_priority`: `low`/
  `medium`/`high`), `description`, `status` (enum `task_status`: `pending`/`completed`),
  `completed_at` (nullable), `created_at`, `updated_at`. Trigger `validate_task_ownership` replica
  `validate_deal_ownership` (Fase 2).
- **`activities`**: `id`, `organization_id`, `type` (enum `activity_type`: `call`/`meeting`/
  `message`/`email`/`note`/`follow_up`/`custom`), `occurred_at`, `owner_id`, `lead_id`/`contact_id`/
  `company_id`/`deal_id` (mesmo padrão de FKs opcionais de `tasks`), `result` (texto livre — a seção
  19 não define um vocabulário fechado de resultado, então não se inventa um enum), `observations`,
  `source_task_id` (FK opcional para `tasks`, preenchida quando a atividade nasce da conclusão de uma
  tarefa), `created_at`. Mesmo trigger de validação cross-org (`validate_activity_ownership`).
- **`calendar_events`**: `id`, `organization_id`, `task_id` (FK única para `tasks`, `on delete
  cascade`), `title`, `type` (espelha `tasks.type`), `starts_at` (timestamptz, combinação de
  `due_date`+`due_time`), `owner_id`, `created_at`. Tabela somente leitura para o cliente — nenhuma
  policy de `insert`/`update`/`delete` direta. Três caminhos de escrita, cada um responsável por um
  caso: (1) trigger `sync_task_calendar_event` (`security definer`) em `tasks`, disparado em
  `insert`/`update` de `due_date`/`due_time` — faz upsert do evento espelho quando ambos ficam
  preenchidos, e remove o evento quando um dos dois deixa de estar preenchido; (2) a RPC
  `complete_task` remove o evento espelho explicitamente ao concluir a tarefa, já que concluir não
  necessariamente altera `due_date`/`due_time` (não há update desses campos para o trigger reagir);
  (3) `on delete cascade` cobre a exclusão da tarefa.
- **Extensão de `activity_log`**: novos valores em `activity_event_type` — `task_created`,
  `task_completed`, `activity_logged`. Toda criação/conclusão de tarefa e todo registro de atividade
  grava uma linha de timeline para **cada** entidade vinculada (lead/contato/empresa/negócio) — mesmo
  padrão polimórfico já usado por `field_changed`/`stage_changed`.

### 2. RPCs e regras de negócio

- **`complete_task(p_task_id, p_activity_result default null, p_activity_observations default
  null)`**: transacional (mesmo padrão de `move_deal_to_stage`). Valida organização, marca
  `status = 'completed'`/`completed_at = now()`, remove o evento espelho em `calendar_events` se
  existir. Se `p_activity_result` ou `p_activity_observations` vier preenchido, insere uma linha em
  `activities` copiando `type` (mapeado do tipo da tarefa), `owner_id` e as FKs de relacionamento da
  tarefa, com `source_task_id = p_task_id` e `occurred_at = now()`. Grava `task_completed` em
  `activity_log` para cada entidade vinculada. O registro de resultado/observações é opcional — a RPC
  não exige isso para concluir.
- **`reschedule_task(p_task_id, p_due_date, p_due_time default null)`**: RPC dedicada (não update
  direto liberado no client) que só atualiza `due_date`/`due_time` — o trigger de `calendar_events`
  reage à mudança normalmente. Existe como RPC nomeada porque "reagendar" é uma ação de primeira
  classe na seção 16, o que facilita adicionar regras futuras (ex.: exigir motivo) sem migrar código
  cliente.
- **Criação/edição comuns** (`title`, `description`, `priority`, `type`, FKs de relacionamento)
  seguem o padrão direto de RLS `insert`/`update`/`delete` (como `deals`) — só status e reagendamento
  passam por RPC, porque só eles têm efeito colateral transacional (gerar `activities`/tocar o evento
  espelho).
- **"Criar próxima tarefa" após concluir** (seção 16: "facilitar imediatamente a criação do próximo
  follow-up"): fluxo só de UI. O diálogo de conclusão, após chamar `complete_task`, oferece abrir o
  formulário de criação de tarefa pré-preenchido com as mesmas FKs de relacionamento e o mesmo
  responsável da tarefa concluída. Sem RPC dedicada.
- **Criar evento direto na Agenda** (seção 18): a UI cria uma `task` normal com `due_date`/`due_time`
  do slot clicado — o trigger de espelho cuida do resto.

### 3. Componentes compartilhados (reaproveitados sem mudança de contrato)

- Sidebar/nav (itens "Tarefas" e "Agenda"), command palette (`⌘K` já lista "criar tarefa"/"agendar
  atividade" na seção 9 — passam a abrir os drawers reais), Timeline (`activity_log`) nos detalhes de
  lead/contato/empresa/negócio, contrato `ActionResult<T>` em toda Server Action, separação
  `*.ts`/`*.actions.ts` para qualquer arquivo com `'use server'`.
- **Não estendido nesta fase** (YAGNI explícito): `custom_field_definitions`, `tags` e `saved_views`
  não ganham `'task'`/`'activity'` no enum — as seções 16-19 não pedem campos customizados nem tags
  em tarefas/atividades. O mecanismo genérico por `entity_type` já existente torna isso trivial de
  adicionar numa fase futura se vier a ser pedido.

### 4. Telas e fluxos novos

- **Central de Tarefas** (`/tarefas`): lista agrupada em seções — Atrasadas, Hoje, Amanhã, Esta
  semana, Futuras, Concluídas. Cada tarefa tem ações inline: concluir (abre diálogo opcional de
  resultado/observações), reagendar (date/time picker inline, chama `reschedule_task`), editar,
  excluir, criar próxima. Filtros por responsável, tipo, prioridade e pipeline (via join
  `tasks.deal_id → deals.pipeline_id`). O bucket "Atrasadas"/"Hoje" usa data local do navegador
  (`getFullYear()`/`getMonth()`/`getDate()`), nunca `toISOString()` — aplicando desde o início a
  lição do bug residual de fuso horário encontrado no Kanban da Fase 2.
- **Agenda** (`/agenda`): calendário com visualizações dia/semana/mês, lendo `calendar_events`.
  Clicar num slot vazio abre o drawer de criação de tarefa com `due_date`/`due_time` pré-preenchidos;
  clicar num evento existente abre a tarefa de origem no mesmo drawer de edição da Central de
  Tarefas — um único componente de tarefa, duas entradas. Grid de calendário próprio e simples, sem
  biblioteca externa pesada (mesma filosofia do Kanban da Fase 2, que fez drag-and-drop nativo sem
  lib).
- **Registro de Atividades**: sem tela de listagem própria nesta fase — atividades aparecem na
  timeline de cada lead/contato/empresa/negócio vinculado, intercaladas com notas e mudanças de
  campo. Também podem ser criadas soltas via um item "registrar atividade" no menu de ações rápidas
  de cada entidade (mesmo padrão de "criar tarefa"/"adicionar nota" já existente nos drawers de
  detalhe da Fase 1/2).
- **Pontos de entrada**: "criar tarefa" e "agendar atividade" no command palette (⌘K) passam a abrir
  os drawers reais; botão "criar tarefa" nas páginas de detalhe de Lead/Contato/Empresa/Negócio,
  pré-preenchendo o vínculo correspondente.
- **Fora desta fase**: o widget "Minhas tarefas de hoje" (seção 5, Home) pertence à Fase 4, que
  consome o bucket "Hoje" da Central de Tarefas já pronto — não é construído aqui.

### 5. Testes e tratamento de erro

- **RLS/multi-tenant**: `tasks`, `activities`, `calendar_events` ganham teste de isolamento com dois
  usuários reais em duas organizações reais — mesmo critério não-negociável das fases anteriores, sem
  mocks. Inclui teste de que uma FK cross-org (ex.: `contact_id` de outra organização numa tarefa da
  própria organização) é rejeitada pelo trigger de validação.
- **TDD para lógica de negócio**: `complete_task` (com e sem resultado/observações, geração de
  `activities` e de `activity_log`, remoção explícita do evento espelho), `reschedule_task`
  (atualização do evento espelho via trigger), trigger `sync_task_calendar_event`
  (criação/atualização/remoção do evento conforme `due_date`/`due_time` mudam), cálculo dos buckets
  da Central de Tarefas com data local (não UTC).
- **Componentes**: Central de Tarefas (agrupamento em buckets, filtros), calendário da Agenda
  (navegação dia/semana/mês, clique em slot vazio vs. evento existente), diálogo de conclusão de
  tarefa.
- **E2E (Playwright, ao final da fase)**: smoke test cobrindo criar tarefa a partir da página de um
  Contato → tarefa aparece na Central de Tarefas no bucket certo → tarefa com horário aparece na
  Agenda → concluir com resultado → evento some da Agenda, atividade e evento de timeline aparecem no
  Contato.
- **Tratamento de erro**: Server Actions continuam o contrato `{ok, data|message}` (nunca `throw`).

## Fora de escopo (explicitamente adiado)

- Sistema de notificações (sino/toast/push) para tarefa vencendo/atrasada — indicadores visuais nas
  próprias telas (Central de Tarefas, Agenda) substituem isso nesta fase; notificações ficam para uma
  fase futura de polimento/notificações, ainda não alocada nas 9 fases.
- Filtro por "equipe" na Central de Tarefas — não existe conceito de time/equipe no modelo de dados
  atual (só membros de organização com papéis); fica para quando essa noção existir de fato.
- Custom fields e tags em Tarefas/Atividades.
- Widget "Minhas tarefas de hoje" na Home — Fase 4.
- Recorrência de tarefas, duração de eventos na Agenda (eventos são pontuais, sem hora de término) —
  não pedidas pelas seções 16-18.

## Critérios de conclusão da fase

- Usuário cria uma tarefa vinculada a um Lead/Contato/Empresa/Negócio (em qualquer combinação,
  inclusive nenhuma) e ela aparece no bucket correto da Central de Tarefas.
- Tarefa com `due_date`+`due_time` aparece automaticamente na Agenda; perder o horário ou ser
  concluída/excluída a remove de lá.
- Concluir uma tarefa marca o status, opcionalmente registra uma Atividade com resultado/observações,
  e oferece criar a próxima tarefa de follow-up pré-preenchida.
- Reagendar uma tarefa atualiza data/hora e reflete imediatamente na Agenda.
- Timeline de Lead/Contato/Empresa/Negócio mostra criação/conclusão de tarefas e atividades
  registradas, intercaladas com notas e mudanças de campo já existentes.
- Dois usuários de organizações diferentes nunca veem Tarefas/Atividades/Eventos um do outro
  (comprovado por teste automatizado), e as RPCs rejeitam FKs de entidades de outra organização.
