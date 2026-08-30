# Fase 2 — Pipeline & Negócios

Status: aprovado para plano de implementação
Data: 2026-08-30

## Contexto

Este é o terceiro de 9 sub-projetos que compõem a construção do CRM Comercial EasyFunnel (ver
`docs/PROMPT_MESTRE.md` — documento fonte de 92 seções com a visão de produto completa; todas as
referências "seção N" abaixo apontam para ele). A Fase 0 (Fundação) entregou multi-tenant via RLS,
autenticação/onboarding e um pipeline padrão mínimo criado no onboarding (`pipelines` +
`pipeline_stages`, só com `select`/`insert`). A Fase 1 (Núcleo CRM) entregou Leads, Contatos,
Empresas e a infraestrutura compartilhada que esta fase reaproveita integralmente: tags, custom
fields, notas, timeline (`activity_log`), listas com filtro/ordenação/saved views.

Esta fase constrói Negócios/Oportunidades, a gestão completa de Pipelines (múltiplos pipelines,
etapas configuráveis) e o Kanban — módulos 12-15 e 26 do PROMPT MESTRE.

## Escopo desta fase

### 1. Modelo de dados

Todas as tabelas novas carregam `organization_id` e seguem o padrão de RLS já estabelecido (RPC
`SECURITY DEFINER` para qualquer escrita que precise de lógica compartilhada, nunca policy de
INSERT direta nesses casos — mesmo padrão de `organizations`/`tags`).

- **`deals`**: `id`, `organization_id`, `title`, `pipeline_id` (FK), `stage_id` (FK
  `pipeline_stages`), `contact_id` (FK opcional para `contacts`), `company_id` (FK opcional para
  `companies` — constraint: `contact_id` e `company_id` não podem ser ambos nulos), `value`
  (numeric), `owner_id` (FK `profiles`, "responsável"), `expected_close_date`, `probability` (int
  0-100), `origem` (texto livre, mesmo padrão de `leads`/`contacts`), `loss_reason_id` (FK opcional
  para `loss_reasons`, só preenchido quando a etapa atual é `lost`), `closed_at` (nullable,
  preenchido quando a etapa atual é `won` ou `lost`), `observações`, `created_at`, `updated_at`.
- **`loss_reasons`**: `id`, `organization_id`, `label`, `created_at` — cadastro por organização,
  mesmo padrão relacional de `tags` (tabela simples + RPC para escrita).
- **`deal_tags`**: junção `deal_id` + `tag_id`, reaproveitando a tabela `tags` já existente da Fase
  1 — quarta tabela de junção explícita, mesmo padrão de `lead_tags`/`contact_tags`/`company_tags`
  (não uma tabela polimórfica genérica).
- **Extensão de `pipeline_stages`**: nova coluna `stage_type` (enum: `open`/`won`/`lost`, default
  `open`). Cada pipeline deve ter **exatamente uma** etapa `won` e **exatamente uma** `lost` — as
  demais são `open`, ordenadas por `position` (coluna já existente). Validação garantida por
  trigger/constraint na RPC de escrita da etapa, não só no client.
- **Extensão de `pipelines`/`pipeline_stages`**: adicionar policies de `update`/`delete` (hoje só
  existe `select`/`insert`, porque só o onboarding da Fase 0 criava o pipeline inicial). Exclusão de
  pipeline é bloqueada se houver `deals` vinculados (mesmo cuidado de exclusão que Tags/Empresas já
  têm na Fase 1).
- **Extensão de `custom_field_definitions`, `notes`, `activity_log`**: adicionar `'deal'` ao enum
  `entity_type`/`record_type` de cada uma. Negócio ganha custom fields, notas e timeline sem nenhuma
  tabela nova — reaproveita a infraestrutura da Fase 1 integralmente.
- **Extensão de `saved_views`**: adicionar `'deal'` ao enum `entity_type` (a tabela já é genérica
  por `entity_type`, criada na Fase 1 para isso).
- **Mudança de etapa registra histórico**: toda RPC que altera `stage_id` de um negócio grava uma
  linha em `activity_log` (`event_type = 'stage_changed'`, `payload = {actor_id, old_stage_id,
  new_stage_id}`) na mesma transação — mesmo padrão de `field_changed`/`converted` da Fase 1.

**RPC de mudança de etapa**: `move_deal_to_stage(p_deal_id, p_stage_id, p_loss_reason_id default
null)` — valida que `p_deal_id` e `p_stage_id.pipeline_id` pertencem à mesma organização do
usuário, atualiza `stage_id`, define `closed_at` se a nova etapa é `won`/`lost`, exige
`p_loss_reason_id` não-nulo se a nova etapa é `lost` (erro de validação caso contrário — o diálogo
do kanban impede isso na UI, mas a RPC não confia só nisso), grava `activity_log`, tudo numa
transação.

### 2. Componentes compartilhados (reaproveitados da Fase 1, sem mudança de contrato)

- **`<EntityTable>`**, sistema de filtros, views salvas, renderizador de Custom Field, Seletor de
  Tags: os cinco componentes genéricos da Fase 1 passam a atender também `deals`, apenas
  configurando `entity_type: 'deal'` e a config de colunas correspondente — nenhum precisa de
  mudança estrutural.

### 3. Telas e fluxos novos

- **Configuração de Pipelines** (`/configuracoes/pipelines`, nova área de settings): listar
  pipelines da organização; criar pipeline (nome + etapas iniciais, uma marcada `won` e uma `lost`
  por padrão); editar nome/reordenar/renomear etapas existentes; excluir pipeline (bloqueado com
  aviso se houver negócios vinculados). CRUD de `loss_reasons` na mesma área.
- **Kanban de negócios** (`/negocios`, visão padrão da rota): seletor de pipeline no topo (suporta
  múltiplos pipelines, seção 13); colunas = etapas do pipeline selecionado, na ordem de `position`.
  Cabeçalho de cada coluna mostra nome da etapa, quantidade de negócios e soma de valor. Cards
  mostram título, contato/empresa, valor, responsável, tags, indicador visual de atraso
  (`expected_close_date` no passado e etapa ainda `open`). Drag-and-drop entre colunas chama
  `move_deal_to_stage`; ao soltar numa etapa `lost`, abre diálogo pedindo o motivo de perda antes de
  confirmar a chamada; ao soltar numa etapa `won`, confirma direto e mostra um retorno visual de
  fechamento.
- **Lista de negócios** (`/negocios?view=lista` ou toggle equivalente na mesma rota): `<EntityTable>`
  com os mesmos filtros/ordenação/seleção múltipla/saved views que Leads/Contatos/Empresas já têm.
- **Detalhe do negócio** (painel lateral amplo, mesmo padrão da página 360º da Fase 1): campos
  essenciais (valor, etapa, responsável, contato, empresa, previsão, probabilidade, origem) editáveis
  inline; timeline central (`activity_log` + `notes` intercalados, incluindo os eventos
  `stage_changed`); painel lateral com tags e custom fields editáveis inline. Sem abas de
  tarefas/conversas/anexos/propostas — ficam para as fases que os constroem (Fase 3, Fase 5, e a
  seção própria de Propostas/Produtos, ainda sem fase definida).
- **Pontos de entrada**: ação "criar negócio" no command palette (mesmo padrão de
  lead/contato/empresa da Fase 1); botão "criar negócio" na página 360º de Contato e na página de
  Empresa, pré-preenchendo o vínculo correspondente; botão "Criar" do header do shell passa a
  incluir "Negócio" na lista de opções.
- **Página 360º de Contato / página de Empresa (Fase 1)**: a seção "Negócios" hoje é um empty state
  fixo — passa a listar de fato os negócios vinculados àquele contato/empresa.

### 4. Testes e tratamento de erro

- **RLS/multi-tenant**: `deals`, `loss_reasons`, `deal_tags` ganham teste de isolamento com dois
  usuários reais em duas organizações reais — mesmo critério não-negociável das fases anteriores,
  sem mocks. Inclui teste específico de que `move_deal_to_stage` rejeita `p_stage_id` de um pipeline
  de outra organização.
- **TDD para lógica de negócio**: `move_deal_to_stage` (transições `open→open`, `open→won`,
  `open→lost` com e sem motivo, rejeição de `stage_id` cross-org), validação de "exatamente uma
  etapa `won` e uma `lost` por pipeline" na RPC de escrita de etapa, exclusão de pipeline bloqueada
  com negócios vinculados, constraint de `contact_id`/`company_id` não-ambos-nulos.
- **Componentes**: kanban (render de colunas a partir de `pipeline_stages`, drag-and-drop chamando a
  RPC certa, diálogo de motivo de perda), formulário de pipeline/etapas.
- **E2E (Playwright, ao final da fase)**: smoke test cobrindo criar negócio a partir da página de um
  Contato → negócio aparece no kanban na etapa inicial → mover para etapa `lost` com motivo → evento
  aparece na timeline do negócio.
- **Tratamento de erro**: Server Actions continuam o contrato `{ok, data|message}` (nunca `throw`).
  Erro de "motivo de perda obrigatório" aparece no próprio diálogo, nunca como toast genérico.

## Fora de escopo (explicitamente adiado)

- Produtos e Serviços (seção 24) e Propostas (seção 25) — o negócio não tem campo de produtos nem
  propostas nesta fase; entram quando essas seções ganharem sua própria fase/spec.
- Tarefas, Atividades manuais estruturadas, Conversas, Anexos no detalhe do negócio — chegam com os
  módulos que os possuem (Fase 3, Fase 5).
- Relatórios/Dashboard Comercial/Funil de Conversão/Pipeline Analytics/Forecast (seções 40-44) —
  Fase 7.
- Regras de distribuição automática de negócios (seção 29) e detecção de duplicidade de negócios —
  não mencionadas para esta fase no PROMPT_MESTRE além do que já existe para Leads/Contatos.

## Critérios de conclusão da fase

- Usuário cria um pipeline novo com etapas próprias (incluindo uma `won` e uma `lost`) e o pipeline
  aparece no seletor do kanban.
- Usuário cria um negócio vinculado a um Contato ou Empresa, ele aparece no kanban na etapa inicial
  do pipeline correspondente.
- Arrastar um negócio para uma etapa `lost` exige motivo de perda antes de confirmar; arrastar para
  `won` fecha o negócio; ambos os casos atualizam o histórico do negócio e os indicadores da coluna
  (quantidade/valor).
- Lista de negócios suporta os mesmos filtros/ordenação/seleção múltipla/saved views que Leads/
  Contatos/Empresas.
- Detalhe do negócio mostra timeline real (incluindo mudanças de etapa) e permite editar tags/custom
  fields inline.
- A seção "Negócios" nas páginas de Contato e Empresa (hoje empty state) lista os negócios reais
  vinculados.
- Dois usuários de organizações diferentes nunca veem Negócios/Pipelines/Motivos de Perda um do
  outro (comprovado por teste automatizado), e a RPC de mudança de etapa rejeita etapas de pipelines
  de outra organização.
