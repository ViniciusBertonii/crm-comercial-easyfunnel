# Fase 1 — Núcleo CRM (Leads, Contatos, Empresas)

Status: aprovado para plano de implementação
Data: 2026-08-30

## Contexto

Este é o segundo de 9 sub-projetos que compõem a construção do CRM Comercial EasyFunnel (ver
`docs/PROMPT_MESTRE.md` — documento fonte de 92 seções com a visão de produto completa; todas as
referências "seção N" abaixo apontam para ele). A Fase 0 (Fundação) entregou o alicerce técnico:
Next.js 15 + Supabase, multi-tenant via RLS, autenticação e onboarding, shell de navegação vazio,
seed de demonstração. Nenhuma entidade de negócio existia até aqui.

Esta fase constrói o núcleo de entidades de pessoas/organizações do CRM: Leads, Contatos e
Empresas — junto com a infraestrutura compartilhada que elas usam (tags, custom fields, listas com
filtro/ordenação, página 360º com timeline). Negócios/Pipeline/Kanban (módulos 12-15 do PROMPT
MESTRE) ficam para a Fase 2, pois dependem de Contatos/Empresas já existirem para se relacionar.

## Escopo desta fase

### 1. Modelo de dados

Todas as tabelas novas carregam `organization_id` e seguem o padrão de RLS já estabelecido na
Fase 0 (`auth.user_organization_ids()`); nenhuma tem policy de INSERT direta quando a operação
exige lógica compartilhada (bulk actions, conversão) — essas passam por RPC `SECURITY DEFINER`,
mesmo padrão de `organizations`/`invitations`.

- **`leads`**: `id`, `organization_id`, `name`, `phone`, `email`, `company_id` (FK opcional para
  `companies`), `position` (cargo), `city`, `state`, `country`, `origem`, `campanha`, `owner_id`
  (FK para `profiles`, "responsável"), `status`, `temperatura` (enum: frio/morno/quente),
  `observações`, `created_at`, `updated_at`, `converted_at` (nullable), `converted_contact_id`
  (nullable FK para `contacts`, preenchido na conversão).
- **`contacts`**: `id`, `organization_id`, `name`, `avatar_url`, `email`, `phone`, `whatsapp`,
  `position`, `company_id` (FK opcional), `birthday`, `city`, `state`, `country`, `owner_id`,
  `origem`, `observações`, `created_at`, `updated_at`, `converted_from_lead_id` (nullable FK,
  rastreabilidade da origem).
- **`companies`**: `id`, `organization_id`, `name`, `domain`, `segmento`, `tamanho`, `phone`,
  `address`, `city`, `state`, `country`, `owner_id`, `observações`, `created_at`, `updated_at`.
- **`tags`**: `id`, `organization_id`, `name`, `color`, `created_at`. Três tabelas de junção
  explícitas — `lead_tags`, `contact_tags`, `company_tags` (`tag_id` + o FK da entidade) — não uma
  tabela polimórfica genérica, para manter o padrão relacional simples que RLS já usa em todo o
  schema.
- **`custom_field_definitions`**: `id`, `organization_id`, `entity_type` (enum: `lead`/`contact`/
  `company` — estendido para `deal` na Fase 2), `name`, `field_type` (enum com os 11 tipos da
  seção 23: `text`, `textarea`, `number`, `currency`, `date`, `datetime`, `checkbox`, `select`,
  `multiselect`, `phone`, `email`, `url`), `options` (jsonb, só para `select`/`multiselect` — lista
  de `{value, label}`), `required` (bool), `position` (int, ordem de exibição), `created_at`.
- **`custom_field_values`**: `id`, `organization_id` (denormalizado — todo teste de RLS do projeto
  exige `organization_id` direto na linha, não só via join), `definition_id` (FK), `record_id`
  (uuid da linha de lead/contato/empresa — o `entity_type` da `definition_id` correspondente diz
  qual tabela), `value` (jsonb, acomoda texto/número/booleano/array de forma uniforme),
  `created_at`, `updated_at`. Unique em `(definition_id, record_id)`.
- **`notes`**: `id`, `organization_id`, `record_type` (enum: `lead`/`contact`/`company`),
  `record_id`, `author_id` (FK `profiles`), `content`, `pinned` (bool), `created_at`, `updated_at`.
- **`activity_log`**: `id`, `organization_id`, `record_type`, `record_id`, `event_type` (enum:
  `created`, `owner_changed`, `tag_added`, `tag_removed`, `field_changed`, `status_changed`,
  `converted`), `payload` (jsonb — `{actor_id, old_value, new_value}` conforme o tipo de evento),
  `created_at`. Alimenta a timeline da página 360º (seção 11). Toda RPC que altera algo relevante
  grava uma linha aqui na mesma transação — nunca é escrito direto pelo client.
- **`saved_views`**: `id`, `organization_id`, `owner_id` (pessoal — sem views compartilhadas nesta
  fase), `entity_type`, `name`, `filters` (jsonb), `columns` (jsonb — visibilidade/ordem/largura),
  `sort` (jsonb), `created_at`.

**Conversão Lead → Contato**: RPC `convert_lead_to_contact(p_lead_id)` — cria um `contacts` copiando
campos relevantes do lead (incluindo `company_id` se houver), marca o lead com `converted_at` +
`converted_contact_id`, grava `activity_log` do tipo `converted` em ambos os registros, tudo numa
transação. Leads e Contatos são entidades separadas (não uma tabela única com campo de status) —
mantém o Lead original como histórico após a conversão.

### 2. Componentes compartilhados

- **`<EntityTable>`**: componente genérico dirigido por config de colunas (`{key, label, type,
  sortable, width}`). Ordenar/esconder/reordenar/redimensionar coluna são interações client-side.
  Filtros e ordenação de **dados** viram parâmetros de URL (`?filter=...&sort=...`) — a página
  (Server Component) lê `searchParams`, monta a query no Supabase já filtrada/ordenada (mantém a
  filtragem sob RLS no servidor) e passa os resultados prontos para o componente renderizar. Torna
  toda visualização compartilhável por link.
- **Seleção múltipla + bulk actions**: barra de ações ao selecionar linhas (mostra quantidade
  selecionada, seção 72) — trocar responsável, adicionar/remover tag, mudar status, excluir. Cada
  ação é uma RPC recebendo um array de ids; grava uma linha de `activity_log` por registro afetado,
  na mesma transação.
- **Sistema de filtros**: condições de `campo + operador + valor`, combináveis por um único
  conector no topo da view — todas em AND, ou todas em OR (sem árvore booleana com grupos mistos).
  Cobre "quando possível AND/OR" (seção 8) sem a complexidade de uma árvore genérica.
- **Views salvas**: botão "Salvar view" grava filtros + colunas + ordenação em `saved_views`. Sem
  salvar, o estado não persiste entre recargas (evita um mecanismo paralelo de "estado não-salvo").
- **Renderizador de Custom Field**: componente compartilhado que lê `custom_field_definitions` da
  entidade e renderiza o input certo para cada um dos 11 tipos — usado no formulário de criar/editar
  e na edição inline da página 360º.
- **Seletor de Tags**: componente compartilhado para criar tag (nome + cor) inline e anexar/remover
  de qualquer entidade — reusado por Leads, Contatos e Empresas.

### 3. Telas e fluxos

- **Listas** (Leads, Contatos, Empresas): `<EntityTable>` com views padrão pré-definidas por
  entidade (seção 7 — "Meus leads", "Leads novos", "Leads sem contato" etc. para Leads; equivalentes
  para Contatos/Empresas).
- **Criação rápida**: modal/drawer curto só com campos essenciais (seção 73); campos adicionais
  (custom fields, tags, endereço completo) numa seção "mais detalhes" recolhida. Campo "empresa" no
  formulário de Lead/Contato é um combobox — busca empresas existentes ou "criar nova empresa: X"
  inline, sem sair do formulário.
- **Página 360º** (compartilhada entre Lead e Contato, seção 11): cabeçalho com dados + ações
  rápidas (criar tarefa, adicionar nota, editar — "ligar"/"enviar mensagem/e-mail" existem
  visualmente mas sem ação real, integração futura da seção 85); timeline central (`activity_log` +
  `notes` intercalados por data); painel lateral com custom fields editáveis inline. Seções que
  dependem de módulos futuros (Negócios, Tarefas) aparecem como empty state ("Nenhum negócio ainda"
  + CTA), mesmo padrão de placeholder já usado no shell da Fase 0 — prontas para popular quando
  Fase 2/3 chegarem.
- **Página de Empresa**: mesmo padrão de cabeçalho + lateral; área central lista Contatos vinculados
  (não uma timeline de eventos da empresa); Negócios/Atividades/Tarefas como empty state.
- **Conversão Lead → Contato**: botão no cabeçalho do Lead abre diálogo de confirmação (permite
  ajustar campos antes de confirmar), chama a RPC, redireciona para a página 360º do Contato criado.
- **Duplicidade leve** (seção 30, sem importação nesta fase): ao criar Lead/Contato, checar e-mail/
  telefone contra registros existentes na mesma organização; se achar, aviso não-bloqueante
  ("Já existe um contato com este e-mail: [link]") com opção de continuar mesmo assim.
- **Integrações com o shell da Fase 0**: botão "Criar" do header passa a abrir de fato os modais de
  criar Lead/Contato/Empresa; busca global passa a buscar nessas 3 entidades; command palette ganha
  as ações "criar lead/contato/empresa" e "ir para Leads/Contatos/Empresas".

### 4. Testes e tratamento de erro

- **RLS/multi-tenant**: toda tabela nova ganha teste de isolamento com dois usuários reais em duas
  organizações reais — mesmo critério não-negociável da Fase 0, sem mocks.
- **TDD para lógica de negócio**: RPC de conversão Lead→Contato, validação de valor por tipo de
  custom field, RPCs de bulk action, query de detecção de duplicidade.
- **Componentes**: `<EntityTable>` (ordenar/filtrar/reordenar coluna), renderizador de custom field
  (os 11 tipos), seletor de tags, diálogo de conversão.
- **E2E (Playwright, ao final da fase)**: smoke test cobrindo criar lead → converter em contato →
  contato aparece na lista → adicionar nota → nota aparece na timeline.
- **Tratamento de erro**: Server Actions continuam o contrato `{ok, data|message}` da Fase 0 (nunca
  `throw`). Aviso de duplicidade é sempre consultivo, nunca bloqueia. Erros de validação de custom
  field aparecem no campo específico, não como erro genérico de topo de formulário.

## Fora de escopo (explicitamente adiado)

- Negócios, Pipeline, Kanban (Fase 2).
- Importação de CSV (seção 31) — fluxo grande por si só (upload, mapeamento, dedup, resumo);
  adiado para uma fase/spec própria mais adiante.
- Views/filtros compartilhados entre usuários (só pessoais nesta fase).
- Atividades manuais estruturadas (ligação/reunião registrada manualmente, seção 19) e Tarefas
  (seção 16) — timeline desta fase cobre só eventos de sistema + Notas; os demais tipos de evento
  chegam com os módulos que os possuem (Fase 3 Tarefas, Fase 5 Conversas).
- Telefonia/WhatsApp/e-mail reais (seção 85) — botões existem visualmente, sem integração.

## Critérios de conclusão da fase

- Usuário cria um Lead manualmente, edita campos, adiciona tags e um custom field, converte o Lead
  em Contato e o Contato aparece na lista com o histórico preservado.
- Usuário cria uma Empresa e vincula Contatos a ela; a página da Empresa lista esses Contatos.
- Listas de Leads/Contatos/Empresas suportam ordenar, filtrar (AND ou OR), esconder/reordenar
  coluna, seleção múltipla com bulk action, e salvar uma view pessoal.
- Página 360º mostra timeline real (eventos de sistema + notas) e permite editar custom fields
  inline.
- Dois usuários de organizações diferentes nunca veem Leads/Contatos/Empresas um do outro
  (comprovado por teste automatizado).
