# Fase V (Identidade visual) — Design

**Status:** aprovado em brainstorming, aguardando revisão do usuário sobre este documento.
**Precede:** um plano por sub-fase, começando por `docs/superpowers/plans/2026-09-12-fase-v1-fundacao.md`
(a ser criado pela skill writing-plans).
**Fonte:** brainstorming visual com o usuário em 2026-09-11/12 (seis rodadas de mockups no
companheiro visual), mais investigação do código atual: `src/app/globals.css`,
`src/components/layout/*`, `src/components/kanban/kanban-board.tsx`, `src/app/(app)/pipeline/page.tsx`,
`src/server/home.ts`, `src/lib/home.ts`, `src/lib/conversations.ts`, `src/lib/reports/*` e as
migrations de `deals`, `conversations`, `messages`, `goals` e `profiles`.
**Mockups aprovados (versionados):** `docs/superpowers/specs/assets/2026-09-12-fase-v/`. São
fragmentos do companheiro visual: abrem direto no navegador, mas sem a moldura de títulos.

## Contexto

Entre a 9.1 (fundação das automações, em produção) e a 9.2 (editor de automações em lista), o
usuário decidiu refazer a identidade visual do CRM, para que o editor já nasça no visual novo. O
diagnóstico do visual atual: é o tema padrão do shadcn (cinzas neutros em `oklch`) com o teal da
marca só no botão, sem personalidade. O incômodo concreto mais citado é o arrastar do pipeline, que
"demora e depois teleporta" sem mostrar onde o cartão vai cair.

A motivação é comercial: há clientes interessados em conhecer a plataforma, e é isto que eles vão
ver.

**Escopo decidido pelo usuário:** pele nova em todo o sistema e redesenho das telas-chave
(**Pipeline, Home e Conversas**); as demais 28 telas só herdam a pele. As telas de Automações ficam
para a 9.2. Se o resultado não satisfizer, um redesenho completo fica em aberto para depois.

## Como a direção foi escolhida (e o que foi rejeitado)

Registrado porque explica regras que parecem arbitrárias:

- A primeira rodada de direções escuras foi **rejeitada por "cara de produto feito direto na IA"**:
  gradiente em título, botão e logo; verde-menta brilhante sobre preto; tudo arredondado dentro de
  caixas com borda. As regras visuais abaixo existem para não voltar a isso.
- O usuário valorizou, repetidamente, **dado exposto** (indicadores, conversão, dias parado) acima de
  enfeite. Foi o que definiu a paleta Petróleo e o cabeçalho do pipeline.
- Direções guardadas e não escolhidas: Painel, Console, Funil Vivo (versão com blocos afunilados),
  Laudo, Salmão, Riso, Cartaz, Moldura. Kanbans não escolhidos: planilha por etapa, régua de prazo,
  mosaico, raias por vendedor. Home não escolhida: painel em faixas e Home do time para gestor.
  Conversas não escolhidas: caixa clássica e uma conversa por cliente.

---

## Bloco A — Tokens, tipografia e troca de tema

### A.1 Vocabulário de cor por função

A escala `gray-*` / `white` / `accent` / `success` / `danger` / `warning` sai. Entram tokens
semânticos, cada um com valor nos dois temas. **Escuro Petróleo é o padrão; claro Gelo é opcional.**

| token | papel | Petróleo (escuro) | Gelo (claro) |
|---|---|---|---|
| `fundo` | fundo da página | `#09191a` | `#f3f6f5` |
| `navegacao` | barra lateral | `#071415` | `#e8eeec` |
| `superficie` | cartão, campo, painel | `#0f2627` | `#ffffff` |
| `superficie-2` | cabeçalho de etapa, bloco secundário | `#123233` | `#dde9e6` |
| `foco` | etapa-alvo ao arrastar, item selecionado | `#1a4a49` | `#c3e0d9` |
| `linha` | divisórias | `#13292a` | `#d3dedb` |
| `linha-forte` | contorno de campo e botão secundário | `#1d3d3d` | `#c3d1ce` |
| `texto-forte` | nome do cliente, títulos, números-chave | `#f3f8f7` | `#0d1b1a` |
| `texto` | corpo | `#dfece9` | `#1d2d2b` |
| `texto-suave` | informação secundária | `#8fb0aa` | `#4a6460` |
| `texto-apagado` | rótulos de seção, marcas não essenciais | `#4f7a75` | `#7f9591` |
| `destaque` | ação principal, item ativo, seleção | areia `#e9d9b0` | teal da marca `#0f766e` |
| `sobre-destaque` | texto sobre `destaque` | `#09191a` | `#ffffff` |
| `ok` | no ritmo, friso normal do cartão | `#1f7a74` | `#0f766e` |
| `aviso` | vence logo, espera média | `#d8a23c` | `#964607` |
| `alerta` | atrasado, parado, erro | `#f08a6a` | `#a8380a` |
| `grafico-1…5` | séries dos gráficos | `#e9d9b0` `#3aa597` `#9cc7bf` `#f08a6a` `#6b9a94` | `#0f766e` `#b45309` `#4a6460` `#a8380a` `#5b8f88` |

**Contraste (calculado em 2026-09-12, WCAG):**

- `texto-forte`, `texto`, `texto-suave`, `aviso` e `alerta` passam **4,5:1** sobre `fundo`,
  `superficie` e `superficie-2` nos dois temas. Os três últimos do Gelo foram escurecidos em relação
  aos mockups (`#55706b`, `#b45309`, `#c2410c`) porque ficavam entre 4,0 e 4,3 sobre `superficie-2`,
  que é o fundo do cabeçalho das etapas.
- **Sobre `foco`, só `texto-forte` e `texto`.** No Petróleo, `texto-suave`/`aviso`/`alerta` ficam
  entre 4,0 e 4,3 sobre `foco`; a etapa-alvo durante o arrasto troca o texto secundário para `texto`.
- `sobre-destaque` sobre `destaque`: 12,9 (Petróleo) e 5,5 (Gelo).
- `texto-apagado` (3,8 e 2,9 sobre `fundo`) **não passa 4,5:1 de propósito**: só em rótulo de seção
  e marca não essencial, nunca como única forma de transmitir informação.
- `grafico-1…5` passam **3:1** (mínimo para elemento gráfico) sobre `fundo` e `superficie` nos dois
  temas.
- O teste de tokens da V.1 recalcula esses contrastes, para uma troca de cor futura não quebrar isso
  em silêncio.

### A.2 Regras visuais (anti-"cara de IA")

1. **Proibido:** gradiente, brilho (glow), sombra decorativa, pílula arredondada. Sombra só no
   cartão levantado durante o arrasto e em painéis sobrepostos (painel lateral, menus, diálogos).
2. **Raio de canto de 0 a 4px.** Nada acima disso.
3. **Estrutura por linhas finas** (`linha`, 1px), não por caixas flutuando.
4. **Todo número em JetBrains Mono**, com `font-variant-numeric: tabular-nums` (valor, contagem,
   data, hora, porcentagem, dias).
5. **Rótulos de seção** em JetBrains Mono, caixa-alta, espaçamento de letra ~0,12em, cor
   `texto-apagado`.
6. **Nome do cliente** sempre em 13,5px, peso 700, `texto-forte`; quebra em até duas linhas antes de
   usar reticências. "Não grande, mas organizado e legível" — requisito literal do usuário.
7. **Ícones** de traço simples (lucide, `stroke-width` ~1,7), nunca preenchidos nem coloridos.
8. Tipografia: **Manrope** (interface) e **JetBrains Mono** (números e rótulos), já carregadas via
   `next/font` em `src/app/layout.tsx` — não muda.

### A.3 Troca de tema

- **Persistência:** coluna nova `profiles.ui_theme text not null default 'dark' check (ui_theme in
  ('dark','light'))`. A escolha acompanha o usuário em qualquer dispositivo.
- **Sem piscar ao carregar:** a escolha é espelhada num cookie; o layout raiz lê o cookie no servidor
  e renderiza `<html data-theme="dark|light">`. Na primeira visita sem cookie vale `dark`, e o cookie
  é gravado a partir do perfil depois do login.
- **Onde se troca:** Configurações e o menu do usuário na barra de topo. A troca grava o perfil
  (Server Action com `ActionResult`), atualiza o cookie e aplica `data-theme` no cliente sem recarregar.
- **Implementação dos tokens:** variáveis CSS sob `:root[data-theme="dark"]` e
  `:root[data-theme="light"]` em `src/app/globals.css`, expostas ao Tailwind v4 no bloco
  `@theme inline` como cores (`bg-superficie`, `text-texto-suave`, `border-linha`…). O bloco `.dark`
  do shadcn e as variáveis `--background`/`--card`/… passam a apontar para os tokens novos, para os
  primitivos do shadcn herdarem sem reescrita desnecessária.
- **Risco a verificar antes de codar:** este é o Next 16, que difere do que se conhece. Ler
  `node_modules/next/dist/docs/` sobre `cookies()` no layout raiz e o efeito disso no modo de
  renderização antes de implementar.

---

## Bloco B — Casca, primitivos e conversão das telas

### B.1 Casca de navegação (N1)

Mockup: `assets/.../navegacao-n1.html`.

- **Barra lateral de 224px** em `navegacao`, com três grupos rotulados:
  - **Vendas:** Início, Leads, Contatos, Empresas, Negócios, Pipeline
  - **Atendimento:** Conversas, Tarefas, Agenda
  - **Gestão:** Relatórios, Metas, Automações, Produtos
  - **Rodapé:** Configurações e o botão de recolher.
- **Item ativo:** fundo `superficie`, filete de 3px em `destaque` à esquerda, ícone em `destaque`.
- **Contadores** à direita do item, em mono: Leads (abertos), Pipeline (negócios abertos), Conversas
  (não lidas, em bloco `destaque`), Tarefas ("N hoje"). Carregados junto com a casca, em consultas de
  contagem; nenhum contador pode tornar a navegação lenta — se algum for caro, sai.
- **Seletor de organização** no topo da barra (hoje está no menu do usuário).
- **Recolher** para só ícones continua existindo, com a escolha lembrada no navegador.
- **Barra de topo (52px):** busca com o atalho `⌘K` visível (abre a paleta de comandos que já
  existe em `command-palette.tsx`), "+ Novo" em `destaque`, notificações e menu do usuário (com a
  troca de tema). Mesmas funções de hoje, pele nova.

### B.2 Primitivos

Os 11 componentes de `src/components/ui/` são reestilizados só com tokens, seguindo A.2. Variantes de
botão: **principal** (`destaque` / `sobre-destaque`), **secundário** (contorno `linha-forte`),
**fantasma** e **perigo** (`alerta`). Modais, menus e formulários das 32 telas mudam junto.

### B.3 Conversão das telas

Situação medida em 2026-09-12: **1.113 usos de classe de cor fixa em 95 dos 138 arquivos `.tsx`**
(mais comuns: `border-gray-200` ×229, `text-gray-500` ×178, `text-gray-700` ×93, `bg-gray-50` ×78),
contra 104 usos de token semântico. Sem converter, `bg-white` continua branco no escuro.

Script versionado em `scripts/` (roda uma vez, fica para auditoria):

1. **Tabela de equivalência explícita** classe antiga → token (ex.: `border-gray-200 → border-linha`,
   `text-gray-500 → text-texto-suave`, `text-gray-900 → text-texto-forte`, `bg-white → bg-superficie`,
   `text-danger-600 → text-alerta`,
   `text-warning-600 → text-aviso`, `bg-accent → bg-destaque`, `hover:bg-accent-hover → hover:…`).
   A tabela é o artefato principal de revisão.
2. **Ambíguos não são adivinhados.** A tabela marca classes como dependentes de contexto, e o script
   as envia para uma **lista de revisão manual** em vez de converter. Casos já conhecidos:
   `text-white` (vira `text-sobre-destaque` automaticamente só quando a mesma `className` tem
   `bg-accent`/`bg-danger`), `bg-gray-50` (às vezes fundo de área, às vezes bloco secundário:
   `bg-fundo` ou `bg-superficie-2`) e `hover:bg-gray-50` em linhas de lista.
3. **Classe de cor fora da tabela faz o script falhar.** Nada passa em silêncio.
4. **Cores de etiqueta** (`style={{ backgroundColor: tag.color }}`) são dado do usuário e não mudam.
5. **Gráficos:** os 4 arquivos que usam `recharts` passam a ler `var(--grafico-N)`, trocando junto com
   o tema.

### B.4 O que garante que nada quebrou

- `tsc --noEmit`, `npm run lint` (sem erro novo além dos 5 `react-hooks/set-state-in-effect`
  pré-existentes), `npm run build` e suíte completa.
- **Teste que proíbe** as classes de cor antigas em `src/` (impede reintrodução).
- `tests/unit/design-tokens.test.ts` passa a exigir o conjunto de tokens semânticos nos dois temas,
  em vez das escalas `accent`/`gray`/`success`/`danger`/`warning`, e recalcula os contrastes de A.1.
- **Revisão visual:** captura automática das 32 rotas nos dois temas (64 imagens) com navegador
  controlado por script, reunidas numa página única revisada por mim e mostrada ao usuário antes de
  fechar a V.1. É a única verificação que pega regressão visual.

---

## Bloco C — Pipeline

Mockups: `assets/.../pipeline-funil-reto-k1.html` e `assets/.../pipeline-cartao-e-painel.html`.

### C.1 Cabeçalho (Funil reto)

- **Indicadores** no topo: Em aberto (soma dos negócios abertos do pipeline), Previsão (ponderada,
  via `computeForecast` de `src/lib/reports/forecast.ts`), Conversão geral (via `computeFunnel` de
  `src/lib/reports/funnel.ts`) e Travados (soma dos abertos que a regra de atenção de
  `src/lib/home.ts` marca como parados, sem atividade ou com tarefa atrasada). **Reaproveitar essas
  funções; não recalcular por outro caminho.**
- **Etapas abertas** com largura **proporcional ao valor em aberto nelas**, com **mínimo de 272px**.
  A proporção reparte só o espaço que sobra depois dos mínimos; com etapas demais o quadro rola na
  horizontal. Etapa com valor zero fica no mínimo.
- **Cabeçalho da etapa:** nome, valor, quantidade e média de dias na etapa (a partir de
  `deals.stage_entered_at` dos abertos).
- **Conversão no encaixe** entre etapas consecutivas, via `computeFunnel` sobre os **últimos 90 dias**
  de `deal_stage_history`. Sem histórico suficiente mostra `—`, nunca `0%`.
- **Ganho e Perdido** (etapas `stage_type` `won`/`lost`) viram duas colunas estreitas no fim, com o
  total do mês corrente; **alargam durante o arrasto** para servirem de alvo. Soltar em Perdido abre
  o diálogo de motivo que já existe.

### C.2 Cartão (K1)

Ordem de leitura: quem é o cliente → o que está sendo vendido → quanto vale → quem cuida → o que fazer.

- **Linha 1 — cliente:** `companies.name`, ou `contacts.name` se o negócio não tiver empresa (a
  constraint `deals_contact_or_company_required` garante um dos dois). Regra A.2.6.
- **Linha 2 — título do negócio**, 12px, `texto-suave`, uma linha com reticências.
- **Valor** (mono) e **dias na etapa** (mono).
- **Responsável** com avatar de iniciais.
- **Próximo passo:** título e prazo da tarefa aberta mais próxima do negócio; sem tarefa aberta,
  "Sem próximo passo" em `alerta`.
- **Friso esquerdo de 3px:** `ok`; `alerta` (e dias em `alerta`) quando a regra de atenção marca o
  negócio como parado, sem atividade ou com tarefa atrasada.
- **Selo "N novas"** em `destaque` quando alguma conversa do contato do negócio tem `unread_count > 0`.
- **Tags** do negócio continuam, discretas, abaixo do responsável.

### C.3 Arrastar (`dnd-kit`, substitui o drag nativo)

- **Clique abre, arrasto move:** `PointerSensor` com distância de ativação de 6px; `KeyboardSensor`
  para mover pelo teclado.
- **Durante o arrasto:** o cartão levanta (única sombra permitida no quadro), a origem fica a 30% de
  opacidade, a etapa-alvo ganha fundo `foco` e contorno `destaque`, e o valor da etapa-alvo mostra o
  total resultante ("92.000 → 114.500").
- **Espaço de destino** tracejado em `destaque`, com a altura do cartão, **na posição exata em que o
  cartão vai ficar**. Como não existe ordem manual (não há coluna de posição em `deals`), a posição
  segue a **ordem fixa da coluna: primeiro os que pedem atenção, depois maior valor**. É isso que
  torna o soltar previsível.
- **Otimista e reversível:** o cartão muda de coluna imediatamente; se a Server Action devolver
  `ok: false`, ele volta e a `message` aparece. Nunca `try/catch` em volta da action.
- **Antes de codar:** confirmar compatibilidade da versão de `dnd-kit` instalada com React 19 /
  Next 16.

### C.4 Painel lateral do negócio (abertura A)

- Clicar no cartão abre um painel que desliza da direita e cobre ~2/3 da largura; o quadro continua
  visível atrás. Estado na URL (`?negocio=<id>`): compartilhável, e voltar/`Esc` fecham.
- **Topo:** cliente (19px/800), título do negócio, idade do negócio; botões Ganho, Perdido,
  "Abrir página ↗" (`/deals/[id]` continua existindo) e fechar. **Régua de etapas clicável** move o
  negócio sem arrastar (mesma action do arrasto, mesmo diálogo de motivo para Perdido). Ao lado:
  probabilidade e fechamento previsto.
- **Coluna esquerda (dados):** Resumo (valor, responsável, fechamento previsto, probabilidade,
  origem), Cliente (contato com cargo, telefone e e-mail; empresa), Tags, Tarefas abertas (com
  "+ tarefa"), Campos personalizados. **Reaproveitar o carregamento e os componentes do detalhe do
  negócio** (`src/app/(app)/deals/[id]/deal-detail-client.tsx`).
- **Coluna direita (conversa):** as conversas do contato do negócio, uma aba por canal, usando
  `conversation-thread` e `message-composer` que já existem, e uma aba "Histórico" com a linha do
  tempo. Sem conversa no canal: "Iniciar conversa" (action que já existe). Negócio só com empresa:
  a coluna pede para adicionar um contato.
- **Honestidade sobre envio:** hoje "Enviar" **registra** a mensagem no CRM, não envia. O compositor
  mostra "envio real a partir da 9.3" (e-mail via Resend). WhatsApp aparece como aba com cadeado
  ("em breve"), não omitido.

---

## Bloco D — Home (H1 Fila do dia)

Mockup: `assets/.../home-h1.html`. **Vale para todos os papéis**, gestor e admin inclusive.

### D.1 A fila

Função pura `buildDailyQueue(input, now)` em `src/lib/`, alimentada por dados que
`getHomeDataWithClient` já carrega mais as conversas aguardando resposta (Bloco E). Ordem fixa:

1. **Atrasado:** tarefas vencidas; negócios abertos com `expected_close_date` hoje.
2. **Cliente aguardando:** conversas abertas atribuídas ao usuário cuja última mensagem é do cliente,
   da espera mais longa para a mais curta.
3. **Reuniões** que começam nas próximas 2 horas.
4. **Tarefas de hoje**, por horário.
5. **Negócios que pedem atenção** (regra atual de `src/lib/home.ts`), por valor decrescente.

**Deduplicação:** um negócio só entra pelo grupo 5 se o motivo não estiver já representado na fila
(ex.: `overdue_task` não gera item de negócio se a tarefa atrasada já está no grupo 1). Um mesmo
cliente pode aparecer duas vezes quando as ações são diferentes (tarefa atrasada + mensagem nova).

**Cada linha:** faixa de cor (`alerta` atrasado, `destaque` cliente aguardando, `ok` demais), tipo e
quando em mono, nome do cliente (regra A.2.6), o motivo em uma linha, e botões de ação.

**Ações — só as que o sistema já sabe fazer:** Responder (abre a conversa), Abrir (abre o painel C.4
do negócio), Concluir e Reagendar tarefa (RPCs `complete_task`/`reschedule_task`), Criar tarefa.
"Ligar" e "Preparar", presentes no mockup, **foram retirados**: não há telefonia e o botão prometeria
algo que não faz.

**Filtros:** Tudo, Atrasadas, Responderam, Negócios, Reuniões, com contagem.

**Saudação:** data e hora em mono, "Bom dia, <nome>." e uma frase-resumo com contagens reais
("9 coisas pedem você hoje, 2 atrasadas") e a distância até a meta, se houver meta.

### D.2 Coluna direita

- **Meta do mês:** meta `goals` com `scope_type = 'user'`, `metric = 'revenue_won'`, período contendo
  hoje. Mostra valor atingido, alvo, porcentagem e **marca de ritmo** = fração do período já
  decorrida, com "à frente"/"atrás". Sem meta: o bloco não aparece.
- **Agenda de hoje** com linha "agora".
- **Semana:** em aberto, tarefas concluídas na semana e ganho no mês (os três de `personalStats`), e
  leads novos = leads criados nos últimos 7 dias visíveis ao usuário.

### D.3 Fuso horário

"Hoje", "atrasada", "agora", "próximas 2 horas" usam os utilitários de `src/lib/dates.ts` e o fuso
fixado do projeto. Houve cinco bugs de fuso neste projeto; este bloco é o lugar típico do sexto.
Testes com relógio fixo **e** com `TZ_OVERRIDE`.

---

## Bloco E — Conversas (C1 Fila de resposta)

Mockup: `assets/.../conversas-c1.html`.

### E.1 Dado novo

- Coluna `conversations.last_message_direction message_direction` (nula só em conversa sem mensagem).
- Mantida pela mesma trigger que hoje atualiza `last_message_at`/`last_message_preview`.
- Migration com **preenchimento retroativo** a partir da mensagem mais recente de cada conversa.
- Índice para a consulta da seção "Aguardando você" (organização, status, direção, `last_message_at`).
- Coluna em tabela que já tem RLS por `organization_id`: nenhuma policy nova, mas coberta pelo teste
  de isolamento (E.4).

### E.2 Lista

- **Aguardando você:** abertas, `last_message_direction = 'inbound'`, ordenadas por
  `last_message_at` **ascendente** (quem espera há mais tempo primeiro). Tempo de espera em mono:
  `texto-suave` até 1h, `aviso` de 1h a 8h, `alerta` acima de 8h.
- **Aguardando o cliente:** abertas, última mensagem nossa, `last_message_at` descendente.
- Cada linha: nome do cliente, tempo, trecho da última mensagem (negrito se não lida), canal e o
  negócio aberto do contato ("Proposta · 31.000") ou "lead · sem negócio".
- Filtros atuais preservados: Minhas, Sem dono, Todas, Arquivadas; padrão por papel como hoje
  (`defaultInboxFilter`). Paginação por cursor preservada, **por seção**.
- **Seletor "por espera / por data"** (a segunda é a ordem cronológica única), lembrado no navegador.

### E.3 Conversa e painel do cliente

- Cabeçalho da conversa: cliente, contato e cargo, tempo de espera; Atribuir, Encerrar e o botão do
  painel. Abas por canal com WhatsApp em cadeado; compositor com o aviso de envio da 9.3.
- **Painel da direita:** negócio aberto mais recente do contato no formato do cartão com régua de
  etapas ("abrir ↗" abre o painel C.4), contato, tarefas e ações rápidas (Marcar ganho, Criar tarefa).
- **Painel recolhível — exigência do usuário ("não quero o chat espremido"):** botão no cabeçalho;
  recolhido, a conversa ocupa toda a largura e o cabeçalho mantém cliente, etapa e valor; escolha
  lembrada no navegador; abre recolhido abaixo de 1280px de largura de janela.

### E.4 Testes específicos

Integração contra o Supabase real: a trigger grava a direção nas duas direções; o preenchimento
retroativo acerta; e **isolamento com dois usuários reais em duas organizações reais** — o usuário da
organização A não enxerga conversas nem a direção da organização B na consulta nova.

---

## Bloco F — Execução

### F.1 Sub-fases

Cada uma com plano próprio (writing-plans) e execução por subagent-driven-development com revisão
final da branch.

| sub-fase | entrega | migration | estado ao final |
|---|---|---|---|
| **V.1 Fundação** | Blocos A e B inteiros | `profiles.ui_theme` | as 32 telas nos dois temas, sem mudança de layout |
| **V.2 Pipeline** | Bloco C | nenhuma | tela de demonstração principal |
| **V.3 Home** | Bloco D | nenhuma | nova tela de entrada |
| **V.4 Conversas** | Bloco E | `conversations.last_message_direction` + trigger + backfill | inbox nova |

As duas migrations são **aditivas** (não apagam nem reescrevem dado). Deploy de cada sub-fase: migration
antes, código depois, com `npx vercel --prod --yes --scope vinibertoni`. Se as sub-fases vão ao ar
uma a uma ou juntas é decisão do usuário, tomada ao fim de cada uma.

**Branch:** uma por sub-fase, como na 9.1 — com consentimento do usuário pedido de novo no início da
execução (o projeto normalmente trabalha direto em `master`).

### F.2 Verificação comum a todas

`tsc --noEmit`, `npm run lint` sem erro novo, `npm run build` e suíte completa (`npm run test` escreve
no Supabase na nuvem; ver README). Subagentes rodam build e suíte como chamada Bash bloqueante com
timeout alto, nunca em background.

Por sub-fase, além disso: V.1 — B.4; V.2 — testes das funções puras (larguras proporcionais com
mínimo, ordem da coluna, posição do espaço de destino) e do caminho real de mover etapa, incluindo
motivo de perda e reversão quando a action falha; V.3 — `buildDailyQueue` com relógio fixo e
`TZ_OVERRIDE`, mais um teste de integração com os dados vindos do banco (lição da 9.1: testar a
função não é testar o caminho); V.4 — E.4.

### F.3 Riscos

1. **Next 16** difere do conhecido (ver `AGENTS.md`): cookie no layout raiz (A.3) e qualquer API de
   rota/renderização — ler a documentação instalada antes.
2. **`dnd-kit` × React 19 / Next 16** (C.3) — verificar antes.
3. **Conversão de 95 arquivos** (B.3) — alteração grande de revisar; mitigada pela tabela explícita,
   pela falha em classe desconhecida, pela lista de ambíguos e pelas 64 capturas.
4. **Tamanho** — maior que a 9.1. A V.1 sozinha já entrega valor visível e pode ir ao ar isolada.

## Fora de escopo

- Telas de Automações (são a 9.2).
- Home do time para gestor (H3) — adição futura possível, sem mexer na H1.
- Ordenação manual de negócios dentro da etapa.
- WhatsApp, SMS e telefonia; envio real de e-mail (9.3).
- Redesenho de layout das 28 telas que só herdam a pele.
- Templates de e-mail de autenticação.
- Tema por organização (a escolha é do usuário).
- Layouts específicos para celular (não piorar o comportamento responsivo atual é requisito; criar
  layout móvel novo não é).
