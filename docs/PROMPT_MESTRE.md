# PROMPT MESTRE — CONSTRUÇÃO DE UM CRM COMPLETO

> Documento fonte da visão de produto do EasyFunnel CRM, fornecido pelo usuário em 2026-08-29.
> Referenciado por número de seção nas specs de cada fase (`docs/superpowers/specs/`). Não editar
> o conteúdo abaixo — é a autoridade original do escopo do produto.

Quero que você construa um CRM completo, moderno, rápido e extremamente agradável de usar.

Este documento define a visão de produto, experiência, funcionalidades, regras de negócio, organização e escopo do sistema.

## REGRA FUNDAMENTAL

Não quero que o produto seja construído como um CRUD genérico com algumas telas de cadastro.

Quero um CRM que pareça um produto SaaS maduro, pensado para uso diário por times comerciais.

O sistema deve transmitir:

* velocidade;
* clareza;
* organização;
* controle;
* produtividade;
* sensação de operação acontecendo em tempo real;
* facilidade para encontrar qualquer informação;
* baixa fricção para executar ações;
* excelente experiência visual.

Tome decisões de produto coerentes quando algum pequeno detalhe não estiver especificado, sempre priorizando usabilidade e simplicidade.

Não reduza funcionalidades importantes apenas para tornar a implementação mais fácil.

---

# 1. VISÃO DO PRODUTO

O CRM deve centralizar toda a operação comercial de uma empresa.

Ele precisa permitir que um time acompanhe:

* leads;
* contatos;
* empresas;
* oportunidades;
* pipelines;
* etapas comerciais;
* tarefas;
* atividades;
* conversas;
* notas;
* compromissos;
* responsáveis;
* produtos e serviços negociados;
* propostas;
* motivos de perda;
* origem dos leads;
* desempenho comercial;
* metas;
* histórico completo dos relacionamentos.

O objetivo é que um vendedor consiga abrir o CRM pela manhã e saber imediatamente:

1. o que precisa fazer;
2. quais oportunidades precisam de atenção;
3. quais leads estão parados;
4. quais negócios estão próximos de fechar;
5. quais tarefas estão atrasadas;
6. quais leads chegaram recentemente;
7. onde estão suas maiores oportunidades.

Um gestor deve conseguir entender rapidamente:

1. como está o pipeline;
2. quanto existe em negociação;
3. quanto pode entrar de receita;
4. onde os negócios estão travando;
5. quais vendedores estão performando melhor;
6. quais canais geram melhores oportunidades;
7. quais etapas possuem maior perda;
8. como está a previsão comercial.

---

# 2. FILOSOFIA DE EXPERIÊNCIA

O CRM deve seguir uma filosofia de:

**menos cliques, mais contexto e ações rápidas.**

Evite telas que obriguem o usuário a abrir várias páginas para executar operações simples.

Sempre que fizer sentido, utilize:

* ações inline;
* drawers laterais;
* modais;
* menus contextuais;
* quick actions;
* atalhos;
* edição inline;
* drag and drop;
* filtros persistentes;
* visualizações configuráveis.

O usuário deve sentir que está manipulando diretamente sua operação comercial.

---

# 3. IDENTIDADE VISUAL E VIBE

Quero uma estética de SaaS premium B2B.

A sensação visual deve ficar entre:

* Linear;
* Attio;
* Stripe;
* Notion;
* HubSpot moderno;
* CRMs SaaS de nova geração.

Não copiar literalmente nenhum produto.

Use essas referências apenas como direção de qualidade.

## Visual

Interface:

* minimalista;
* moderna;
* elegante;
* profissional;
* espaçosa sem desperdiçar área;
* alta densidade de informação quando necessário;
* extremamente legível;
* consistente.

Evitar:

* excesso de gradientes;
* excesso de sombras;
* cards gigantes;
* elementos decorativos sem função;
* visual infantil;
* dashboard cheio de gráficos apenas para preencher espaço;
* interfaces com aparência de template genérico;
* ícones exageradamente grandes;
* excesso de bordas.

## Hierarquia

Utilizar contraste e hierarquia visual para diferenciar:

* informação primária;
* informação secundária;
* metadados;
* ações;
* alertas;
* status.

O usuário precisa saber naturalmente onde olhar.

---

# 4. ESTRUTURA PRINCIPAL DA APLICAÇÃO

A navegação principal deve contemplar:

* Início
* Leads
* Contatos
* Empresas
* Negócios
* Pipeline
* Tarefas
* Agenda
* Conversas
* Relatórios
* Automações
* Produtos
* Configurações

A organização pode ser refinada se houver uma experiência melhor, mas todas essas áreas devem existir funcionalmente.

A navegação deve ser rápida e manter contexto.

---

# 5. HOME / CENTRAL DE TRABALHO

A página inicial não deve ser apenas um dashboard executivo.

Ela deve funcionar como uma verdadeira central de trabalho.

Mostrar coisas como:

### Minhas tarefas de hoje

Separar:

* atrasadas;
* hoje;
* próximas.

### Negócios que precisam de atenção

Identificar, por exemplo:

* negócio sem atividade recente;
* negócio parado na etapa;
* negócio próximo da data prevista de fechamento;
* tarefa atrasada;
* negócio de alto valor.

### Leads recentes

Mostrar leads recém-criados ou recém-atribuídos.

### Agenda

Mostrar:

* reuniões;
* ligações;
* compromissos;
* follow-ups.

### Resumo pessoal

Exibir:

* pipeline sob responsabilidade;
* negócios ganhos no período;
* negócios abertos;
* tarefas concluídas;
* meta;
* progresso da meta.

### Atividade recente

Feed compacto mostrando acontecimentos relevantes.

---

# 6. LEADS

Criar um módulo completo de leads.

Cada lead pode conter:

* nome;
* telefone;
* e-mail;
* empresa;
* cargo;
* cidade;
* estado;
* país;
* origem;
* campanha;
* responsável;
* status;
* temperatura;
* tags;
* observações;
* data de criação;
* última interação;
* próxima atividade;
* campos personalizados.

Permitir criação manual de lead.

Permitir edição rápida.

Permitir seleção múltipla.

Permitir ações em massa.

Exemplos:

* alterar responsável;
* adicionar tag;
* remover tag;
* mudar status;
* excluir;
* mover;
* criar tarefa.

---

# 7. VISUALIZAÇÃO DE LISTAS

As listas devem ser extremamente poderosas.

Permitir:

* ordenar colunas;
* esconder colunas;
* reorganizar colunas;
* redimensionar colunas;
* filtros;
* busca;
* seleção múltipla;
* paginação ou carregamento progressivo;
* salvar visualizações.

Exemplos de visualizações:

* Todos os leads
* Meus leads
* Leads novos
* Leads sem contato
* Leads quentes
* Leads sem atividade
* Leads criados esta semana

O usuário deve poder criar suas próprias visualizações.

---

# 8. FILTROS

Criar um sistema avançado de filtros.

Exemplos:

* responsável é;
* responsável não é;
* etapa é;
* etapa não é;
* tag contém;
* origem é;
* valor maior que;
* valor menor que;
* criado depois de;
* criado antes de;
* última atividade;
* próxima atividade;
* campo personalizado.

Permitir combinar múltiplas condições.

Quando possível:

AND

OR

O sistema de filtros deve parecer poderoso sem ficar complicado.

---

# 9. CONTATOS

Contato representa uma pessoa.

Informações possíveis:

* nome;
* foto/avatar;
* e-mail;
* telefone;
* WhatsApp;
* cargo;
* empresa;
* aniversário;
* localização;
* responsável;
* tags;
* origem;
* observações;
* campos personalizados.

Um contato pode possuir:

* vários negócios;
* várias atividades;
* várias tarefas;
* várias conversas;
* notas;
* anexos.

---

# 10. EMPRESAS

Criar cadastro de empresas.

Campos:

* nome;
* domínio;
* segmento;
* tamanho;
* telefone;
* endereço;
* cidade;
* estado;
* país;
* responsável;
* tags;
* observações;
* campos personalizados.

Relacionar contatos à empresa.

Relacionar negócios à empresa.

Na página da empresa mostrar:

* contatos;
* negócios;
* atividades;
* tarefas;
* notas;
* histórico.

---

# 11. PÁGINA 360º DO CONTATO / LEAD

Essa é uma das telas mais importantes do sistema.

Ao abrir uma pessoa, mostrar um workspace completo.

## Cabeçalho

Mostrar:

* nome;
* empresa;
* cargo;
* telefone;
* e-mail;
* responsável;
* tags;
* status.

Ações rápidas:

* ligar;
* enviar mensagem;
* enviar e-mail;
* criar tarefa;
* adicionar nota;
* criar negócio;
* agendar atividade;
* editar.

## Área central

Timeline cronológica.

Mostrar:

* criação;
* alteração de responsável;
* mensagens;
* e-mails;
* ligações;
* reuniões;
* notas;
* tarefas;
* mudança de etapa;
* criação de negócios;
* propostas;
* alterações importantes.

## Área lateral

Mostrar dados principais e custom fields.

A edição deve poder ser feita rapidamente.

---

# 12. NEGÓCIOS / OPORTUNIDADES

Negócio representa uma oportunidade comercial.

Campos essenciais:

* título;
* contato;
* empresa;
* pipeline;
* etapa;
* valor;
* responsável;
* previsão de fechamento;
* probabilidade;
* origem;
* produtos;
* tags;
* observações;
* motivo de perda;
* campos personalizados.

Cada negócio deve possuir histórico próprio.

---

# 13. PIPELINES

Permitir criar múltiplos pipelines.

Exemplos:

* Vendas
* Pré-vendas
* Parcerias
* Renovação
* Upsell

Cada pipeline possui suas próprias etapas.

Exemplo:

Novo Lead

↓

Contato realizado

↓

Qualificado

↓

Reunião agendada

↓

Proposta enviada

↓

Negociação

↓

Fechado ganho

ou

Fechado perdido

---

# 14. KANBAN DO PIPELINE

Essa deve ser uma das telas centrais do sistema.

Mostrar oportunidades como cards.

Cada card pode mostrar:

* título;
* contato;
* empresa;
* valor;
* responsável;
* última atividade;
* próxima atividade;
* tags;
* indicador de atraso.

Permitir drag and drop entre etapas.

Ao mover negócio:

* atualizar etapa;
* registrar no histórico;
* atualizar indicadores.

Ao mover para perdido:

abrir diálogo perguntando motivo da perda.

Ao mover para ganho:

registrar fechamento.

Mostrar no topo de cada coluna:

* nome da etapa;
* quantidade de negócios;
* valor total.

---

# 15. DETALHE DO NEGÓCIO

Abrir negócio em tela completa ou painel lateral amplo.

Mostrar:

* valor;
* etapa;
* responsável;
* contato;
* empresa;
* previsão;
* probabilidade;
* produtos;
* origem.

Abaixo:

timeline completa.

Também mostrar:

* tarefas;
* atividades;
* notas;
* anexos;
* propostas;
* conversas;
* alterações.

Ações rápidas devem estar sempre acessíveis.

---

# 16. TAREFAS

Criar sistema completo de tarefas.

Tipos:

* ligação;
* WhatsApp;
* e-mail;
* reunião;
* follow-up;
* tarefa geral;
* outro.

Cada tarefa possui:

* título;
* tipo;
* responsável;
* lead/contato relacionado;
* negócio relacionado;
* prazo;
* horário;
* prioridade;
* descrição;
* status.

Permitir:

* concluir;
* reagendar;
* editar;
* excluir;
* criar próxima tarefa.

Ao concluir uma tarefa comercial, facilitar imediatamente a criação do próximo follow-up.

---

# 17. CENTRAL DE TAREFAS

Criar visão específica com:

* atrasadas;
* hoje;
* amanhã;
* esta semana;
* futuras;
* concluídas.

Permitir filtros por:

* responsável;
* equipe;
* tipo;
* pipeline;
* prioridade.

Deve ser extremamente fácil trabalhar dezenas de tarefas sequencialmente.

---

# 18. AGENDA

Criar visão de calendário.

Visualizações:

* dia;
* semana;
* mês.

Mostrar:

* reuniões;
* ligações agendadas;
* follow-ups;
* tarefas com horário.

Permitir criar eventos diretamente no calendário.

---

# 19. ATIVIDADES

Atividades representam interações comerciais.

Tipos:

* chamada;
* reunião;
* mensagem;
* e-mail;
* nota;
* follow-up;
* atividade customizada.

Registrar:

* data;
* responsável;
* pessoa relacionada;
* negócio relacionado;
* resultado;
* observações.

---

# 20. CONVERSAS

Criar uma central de conversas preparada para centralizar comunicação com contatos.

A interface deve lembrar uma inbox moderna.

Estrutura:

## Coluna esquerda

Lista de conversas.

Mostrar:

* nome;
* avatar;
* última mensagem;
* horário;
* canal;
* não lidas.

## Centro

Conversa.

Mostrar histórico de mensagens.

Campo para responder.

## Painel lateral

Informações do contato:

* dados;
* tags;
* responsável;
* negócios;
* etapa;
* tarefas;
* notas.

Mesmo que integrações externas sejam adicionadas posteriormente, toda a experiência e estrutura do produto devem estar preparadas para isso.

---

# 21. NOTAS

Permitir criar notas relacionadas a:

* contato;
* empresa;
* negócio.

Notas devem conter:

* autor;
* data;
* conteúdo.

Permitir:

* editar;
* excluir;
* fixar.

---

# 22. TAGS

Criar sistema global de tags.

Permitir:

* criar;
* editar;
* excluir;
* definir cor;
* adicionar rapidamente.

Tags podem ser utilizadas em:

* leads;
* contatos;
* negócios;
* empresas.

---

# 23. CUSTOM FIELDS

Criar sistema de campos personalizados.

Tipos possíveis:

* texto;
* texto longo;
* número;
* moeda;
* data;
* data e hora;
* checkbox;
* seleção única;
* seleção múltipla;
* telefone;
* e-mail;
* URL.

Permitir definir campos específicos para:

* contatos;
* empresas;
* negócios.

---

# 24. PRODUTOS E SERVIÇOS

Criar catálogo de produtos.

Produto pode possuir:

* nome;
* descrição;
* código;
* preço;
* categoria;
* status.

Negócios podem possuir múltiplos produtos.

Permitir:

* quantidade;
* preço unitário;
* desconto;
* subtotal.

O valor total do negócio pode ser calculado a partir dos itens.

---

# 25. PROPOSTAS

Criar estrutura para propostas comerciais.

Uma proposta deve estar relacionada a um negócio.

Possuir:

* cliente;
* itens;
* valores;
* descontos;
* observações;
* validade;
* status.

Status:

* rascunho;
* enviada;
* visualizada;
* aceita;
* recusada;
* expirada.

Registrar eventos relacionados à proposta no histórico do negócio.

---

# 26. MOTIVOS DE PERDA

Permitir configurar motivos de perda.

Exemplos:

* preço;
* sem orçamento;
* escolheu concorrente;
* não respondeu;
* timing;
* sem fit;
* projeto cancelado;
* outro.

Ao marcar negócio como perdido, exigir ou sugerir o motivo de perda conforme configuração.

Esses dados devem alimentar relatórios.

---

# 27. ORIGENS

Permitir cadastrar e acompanhar origem do lead.

Exemplos:

* Meta Ads;
* Google Ads;
* indicação;
* orgânico;
* evento;
* outbound;
* parceiro;
* WhatsApp;
* formulário;
* importação.

Separar quando necessário:

Origem

Campanha

UTM Source

UTM Medium

UTM Campaign

UTM Content

UTM Term

---

# 28. AUTOMAÇÕES

Criar uma área visual de automações comerciais.

Estrutura:

**Gatilho → condições → ações**

Exemplos de gatilhos:

* lead criado;
* negócio criado;
* negócio mudou de etapa;
* negócio ganho;
* negócio perdido;
* tag adicionada;
* campo alterado;
* tarefa concluída;
* negócio parado por determinado período.

Exemplos de condições:

* pipeline;
* etapa;
* responsável;
* origem;
* tag;
* valor;
* campos personalizados.

Exemplos de ações:

* criar tarefa;
* alterar responsável;
* alterar etapa;
* adicionar tag;
* remover tag;
* atualizar campo;
* criar negócio;
* registrar atividade;
* criar alerta.

A interface deve permitir que automações sejam entendidas visualmente.

---

# 29. REGRAS DE DISTRIBUIÇÃO

Preparar o CRM para distribuição automática de leads.

Possibilidades:

* responsável fixo;
* round robin;
* distribuição entre equipe;
* distribuição condicionada por origem;
* distribuição condicionada por região;
* distribuição condicionada por produto.

---

# 30. DUPLICIDADE

O CRM deve ajudar a evitar registros duplicados.

Detectar possíveis duplicidades por:

* telefone;
* e-mail;
* combinações de dados.

Ao detectar possível duplicidade:

avisar o usuário.

Permitir:

* visualizar registro existente;
* continuar;
* mesclar registros quando apropriado.

---

# 31. IMPORTAÇÃO

Criar fluxo de importação de dados.

Experiência desejada:

1. carregar arquivo;
2. visualizar dados;
3. mapear colunas;
4. escolher destino;
5. definir tratamento de duplicidades;
6. validar;
7. importar;
8. mostrar resumo.

Mostrar:

* importados;
* atualizados;
* ignorados;
* erros.

---

# 32. EXPORTAÇÃO

Permitir exportar dados de listas e relatórios respeitando filtros aplicados.

---

# 33. BUSCA GLOBAL

Criar uma busca global rápida.

Deve encontrar:

* contatos;
* leads;
* empresas;
* negócios;
* telefones;
* e-mails.

Deve ser acessível facilmente em qualquer tela.

Preferencialmente com experiência semelhante a command palette.

---

# 34. COMMAND PALETTE

Criar uma central de comandos acessível por teclado.

Exemplos:

* criar lead;
* criar contato;
* criar negócio;
* criar tarefa;
* pesquisar contato;
* navegar para pipeline;
* navegar para tarefas;
* navegar para relatórios.

A aplicação deve parecer eficiente também para power users.

---

# 35. NOTIFICAÇÕES

Criar central de notificações.

Exemplos:

* lead atribuído;
* tarefa vencendo;
* tarefa atrasada;
* negócio atribuído;
* comentário ou menção;
* negócio parado;
* mudança relevante.

Permitir marcar como lida.

---

# 36. MENÇÕES

Em notas ou áreas colaborativas, permitir mencionar usuários:

@nome

Gerar notificação para a pessoa mencionada.

---

# 37. USUÁRIOS

O CRM deve suportar múltiplos usuários.

Usuário possui:

* nome;
* avatar;
* e-mail;
* função;
* equipe;
* status.

---

# 38. EQUIPES

Permitir criar equipes.

Exemplos:

* SDR;
* Closers;
* Customer Success;
* Unidade SP;
* Unidade RS.

Usuários podem ser associados a equipes.

Isso deve poder ser usado em:

* filtros;
* relatórios;
* distribuição;
* permissões.

---

# 39. PERMISSÕES

Criar sistema de permissões.

Exemplos de perfis:

Administrador

Gestor

Vendedor

SDR

Visualizador

Permitir controlar acesso a áreas e ações relevantes.

Também considerar visibilidade dos registros:

* todos;
* equipe;
* próprios.

---

# 40. RELATÓRIOS

Relatórios devem ajudar a tomar decisões.

Evite criar apenas gráficos genéricos.

Criar relatórios relevantes comercialmente.

---

# 41. DASHBOARD COMERCIAL

Mostrar indicadores como:

* negócios criados;
* negócios ganhos;
* negócios perdidos;
* receita ganha;
* valor do pipeline;
* ticket médio;
* taxa de conversão;
* ciclo médio de vendas;
* atividades realizadas;
* previsão de fechamento.

Permitir selecionar período.

Comparar com período anterior quando fizer sentido.

---

# 42. FUNIL DE CONVERSÃO

Mostrar conversão entre etapas.

Exemplo:

100 novos leads

70 contatados

45 qualificados

25 propostas

12 ganhos

Mostrar:

* quantidade;
* percentual;
* perda entre etapas.

---

# 43. PIPELINE ANALYTICS

Mostrar:

* valor em cada etapa;
* quantidade de negócios;
* tempo médio por etapa;
* conversão;
* negócios parados.

---

# 44. FORECAST

Criar previsão comercial.

Considerar:

* valor do negócio;
* etapa;
* probabilidade;
* previsão de fechamento.

Mostrar:

* pipeline total;
* pipeline ponderado;
* negócios prováveis;
* negócios fechados.

Permitir visualização por:

* vendedor;
* equipe;
* período;
* pipeline.

---

# 45. PERFORMANCE DE VENDEDORES

Mostrar por vendedor:

* oportunidades;
* valor de pipeline;
* vendas;
* receita;
* conversão;
* ticket médio;
* atividades;
* ciclo médio;
* perdas.

Não criar apenas ranking.

Permitir analisar os indicadores individualmente.

---

# 46. RELATÓRIO DE ORIGENS

Mostrar por origem:

* leads;
* oportunidades;
* negócios ganhos;
* receita;
* conversão;
* ticket médio.

Quando existirem dados de campanha, permitir aprofundar a análise.

---

# 47. MOTIVOS DE PERDA

Criar relatório mostrando:

* principais motivos;
* quantidade;
* valor perdido;
* evolução;
* distribuição por vendedor;
* distribuição por etapa.

---

# 48. METAS

Permitir criar metas.

Exemplos:

* receita;
* negócios ganhos;
* reuniões;
* oportunidades criadas;
* atividades.

Meta pode pertencer a:

* usuário;
* equipe.

Mostrar progresso.

---

# 49. AUDITORIA E HISTÓRICO

Alterações importantes precisam ser registradas.

Exemplos:

* responsável alterado;
* etapa alterada;
* valor alterado;
* negócio ganho;
* negócio perdido;
* campos importantes alterados.

Mostrar:

quem fez;

quando;

valor anterior;

novo valor.

---

# 50. FAVORITOS E VIEWS

Permitir favoritar:

* filtros;
* views;
* relatórios;
* pipelines.

O CRM deve se adaptar ao fluxo de trabalho do usuário.

---

# 51. PERSONALIZAÇÃO DE TABELAS

Usuário deve poder escolher:

* quais campos aparecem;
* ordem;
* largura;
* ordenação;
* filtros.

Preferências devem ser mantidas.

---

# 52. ESTADOS VAZIOS

Nenhuma tela deve simplesmente aparecer vazia.

Criar empty states úteis.

Exemplo:

"Você ainda não possui negócios neste pipeline."

CTA:

"Criar primeiro negócio"

Quando apropriado, explicar rapidamente o propósito daquela área.

---

# 53. LOADING

Evite loading screens agressivas.

Utilizar skeleton states quando apropriado.

A experiência deve parecer rápida.

---

# 54. FEEDBACK DE AÇÕES

Todas as ações importantes devem fornecer feedback.

Exemplos:

* lead criado;
* tarefa concluída;
* negócio atualizado;
* tag adicionada;
* alterações salvas.

Utilizar feedback visual discreto.

---

# 55. CONFIRMAÇÕES

Não bombardear o usuário com confirmações.

Usar confirmação principalmente para ações destrutivas ou irreversíveis.

Exemplos:

* exclusão;
* remoção em massa;
* alterações críticas.

---

# 56. RESPONSIVIDADE

Priorizar experiência desktop, pois será a principal ferramenta operacional do time comercial.

Ainda assim, criar uma experiência responsiva utilizável em telas menores.

No mobile, priorizar:

* contatos;
* negócio;
* tarefas;
* agenda;
* conversas;
* ações rápidas.

---

# 57. DETALHES DE UX IMPORTANTES

Adicionar quando fizer sentido:

* tooltips;
* atalhos;
* breadcrumbs;
* hover states;
* menus contextuais;
* drag and drop;
* undo para certas ações;
* autosave;
* busca incremental;
* filtros rápidos;
* seleção múltipla;
* bulk actions.

---

# 58. SIDEBAR

Sidebar precisa ser compacta e funcional.

Permitir recolher.

Separar áreas principais das configurações.

Mostrar visualmente qual seção está ativa.

Não criar uma sidebar excessivamente larga.

---

# 59. HEADER

O header global pode concentrar:

* busca;
* criar novo;
* notificações;
* perfil.

Evite duplicar ações desnecessariamente.

---

# 60. BOTÃO GLOBAL "CRIAR"

Ter um botão de criação rápida.

Permitir criar:

* lead;
* contato;
* empresa;
* negócio;
* tarefa;
* atividade.

Disponível globalmente.

---

# 61. ONBOARDING

Criar uma experiência inicial simples.

Possível fluxo:

1. boas-vindas;
2. criar primeiro pipeline;
3. configurar etapas;
4. adicionar ou importar contatos;
5. adicionar equipe;
6. começar a operar.

Não transformar onboarding em um wizard obrigatório extremamente longo.

Usuário deve poder ignorar.

---

# 62. CONFIGURAÇÕES

Organizar configurações em áreas claras.

## Geral

* nome da empresa;
* informações gerais;
* preferências.

## Usuários

* usuários;
* convites;
* status.

## Equipes

* criação;
* membros.

## Pipelines

* pipelines;
* etapas;
* ordem.

## Campos personalizados

* contatos;
* empresas;
* negócios.

## Tags

* gerenciamento.

## Motivos de perda

* gerenciamento.

## Produtos

* configurações relacionadas.

## Automações

* regras.

## Permissões

* perfis;
* níveis de acesso.

---

# 63. DADOS DE DEMONSTRAÇÃO

O sistema precisa ter dados de demonstração coerentes para que todas as telas possam ser avaliadas.

Criar dados realistas como:

* vendedores;
* leads;
* contatos;
* empresas;
* pipelines;
* oportunidades;
* tarefas;
* atividades;
* mensagens;
* produtos;
* propostas;
* metas.

Não usar apenas:

"Teste 1"

"Usuário teste"

"Empresa teste"

Criar informações que façam o CRM parecer uma empresa real operando.

---

# 64. CONSISTÊNCIA

Garantir consistência absoluta em:

* espaçamento;
* typography;
* labels;
* botões;
* formulários;
* tabelas;
* modais;
* drawers;
* status;
* badges;
* menus;
* feedback.

Uma mesma ação deve se comportar da mesma maneira em diferentes partes da aplicação.

---

# 65. NÃO CRIAR TELAS ISOLADAS

As funcionalidades precisam conversar entre si.

Exemplo:

Contato

↓

possui negócio

↓

negócio está no pipeline

↓

negócio possui tarefa

↓

tarefa aparece na agenda

↓

atividade aparece no histórico

↓

negócio entra nos relatórios

↓

resultado afeta meta do vendedor.

Quero um sistema conectado, não um conjunto de telas desconectadas.

---

# 66. MODELO MENTAL DO CRM

Considere principalmente estas entidades:

PESSOA

↕

EMPRESA

↕

NEGÓCIO

↕

PIPELINE

Ao redor delas existem:

* atividades;
* tarefas;
* mensagens;
* notas;
* produtos;
* propostas;
* tags;
* arquivos;
* automações;
* usuários.

Essa relação deve permanecer clara em toda a experiência.

---

# 67. EXPERIÊNCIA DO VENDEDOR

Imagine um vendedor usando o CRM diariamente.

Fluxo ideal:

Abre o CRM.

↓

Vê tarefas atrasadas.

↓

Abre tarefa.

↓

Liga para contato.

↓

Registra resultado.

↓

Atualiza negócio.

↓

Move etapa.

↓

Agenda próxima ação.

↓

Vai imediatamente para próxima tarefa.

Esse fluxo precisa ser extremamente eficiente.

---

# 68. EXPERIÊNCIA DO GESTOR

Imagine um gerente comercial entrando no CRM.

Fluxo:

Abre dashboard.

↓

Analisa meta.

↓

Analisa forecast.

↓

Enxerga pipeline.

↓

Identifica negócios parados.

↓

Filtra por vendedor.

↓

Abre negócio.

↓

Analisa histórico.

↓

Toma ação.

O CRM precisa permitir isso sem navegar por dezenas de telas.

---

# 69. PRINCÍPIO DE "PRÓXIMA AÇÃO"

Uma oportunidade comercial sem próxima ação é um risco.

Portanto, dê destaque para negócios sem atividade futura.

Criar indicadores como:

"Sem próxima atividade"

"Tarefa atrasada"

"Parado há 8 dias"

Isso deve aparecer principalmente em:

* pipeline;
* dashboard;
* lista de negócios;
* detalhes do negócio.

---

# 70. SAÚDE DO NEGÓCIO

Criar sinais visuais simples que ajudem a identificar:

Saudável

Atenção

Em risco

Esses sinais podem considerar fatores como:

* ausência de interação;
* tarefa vencida;
* tempo excessivo em uma etapa;
* data prevista próxima;
* falta de próxima atividade.

Evitar criar uma inteligência artificial fictícia.

Esses indicadores podem ser baseados em regras claras.

---

# 71. QUICK PREVIEW

Quando possível, permitir visualizar rapidamente informações sem abandonar a tela atual.

Exemplo:

clicar em um contato dentro do pipeline pode abrir um painel lateral com informações.

Isso evita perda de contexto.

---

# 72. BULK OPERATIONS

Operações em massa são importantes.

Permitir selecionar vários registros e:

* adicionar tag;
* trocar responsável;
* alterar etapa;
* criar tarefa;
* excluir;
* alterar campos apropriados.

Sempre mostrar quantos registros estão selecionados.

---

# 73. QUALIDADE DOS FORMULÁRIOS

Evite formulários enormes.

Mostrar inicialmente campos essenciais.

Campos adicionais podem estar em seções.

Priorizar:

criação rápida

*

edição posterior.

---

# 74. FORMATAÇÃO DE DADOS

Tratar corretamente:

* telefone;
* moeda;
* percentual;
* datas;
* horários;
* valores monetários.

Não mostrar informação bruta sem formatação.

---

# 75. ACESSIBILIDADE

Manter boa:

* legibilidade;
* navegação;
* contraste;
* área de clique;
* feedback de foco.

---

# 76. ERROS

Mensagens de erro devem ser compreensíveis.

Não mostrar mensagens técnicas para usuário final.

Exemplo ruim:

"Error 500 foreign key constraint."

Exemplo correto:

"Não foi possível excluir este pipeline porque existem negócios associados a ele."

---

# 77. PERFORMANCE PERCEBIDA

Independentemente da implementação escolhida, o produto deve parecer rápido.

Ao executar ações comuns:

* edição;
* drag and drop;
* filtros;
* mudança de etapa;
* conclusão de tarefas;

a interface deve responder imediatamente sempre que possível.

---

# 78. ESCOPO PRIORITÁRIO

Considere como núcleo obrigatório:

1. autenticação e experiência de usuário;
2. dashboard inicial;
3. leads;
4. contatos;
5. empresas;
6. negócios;
7. múltiplos pipelines;
8. kanban;
9. detalhes completos;
10. timeline;
11. tarefas;
12. agenda;
13. atividades;
14. tags;
15. custom fields;
16. produtos;
17. propostas;
18. usuários;
19. equipes;
20. permissões;
21. filtros;
22. views;
23. busca global;
24. notificações;
25. relatórios;
26. forecast;
27. metas;
28. automações;
29. importação;
30. configurações.

Não quero apenas protótipos dessas áreas.

Quero que sejam integradas e tenham fluxo funcional.

---

# 79. CRITÉRIO PARA TOMADA DE DECISÃO

Sempre que precisar escolher entre duas abordagens de UX, priorize nesta ordem:

1. menos fricção;
2. menos cliques;
3. maior clareza;
4. preservação de contexto;
5. consistência;
6. velocidade;
7. aparência premium.

---

# 80. O QUE EVITAR

Não quero:

* aparência de painel administrativo genérico;
* dashboards genéricos;
* menu com dezenas de itens desorganizados;
* formulários enormes;
* modais para absolutamente tudo;
* navegação lenta;
* páginas vazias;
* funcionalidades falsas;
* botões sem ação;
* gráficos decorativos;
* dados fictícios ruins;
* páginas repetitivas;
* layouts inconsistentes;
* conteúdo excessivamente espaçado;
* excesso de cards.

Também não quero que cada entidade seja simplesmente:

Lista

→

Cadastro

→

Editar

→

Excluir.

Quero workflows reais.

---

# 81. MICROINTERAÇÕES

Adicionar pequenas microinterações que transmitam qualidade:

* hover em cards;
* feedback de drag;
* conclusão visual de tarefa;
* badges;
* menus;
* alterações inline;
* transições rápidas;
* estados ativos.

Devem ser sutis.

Nunca colocar animação simplesmente por estética.

---

# 82. DENSIDADE

O CRM é uma ferramenta operacional.

Não tenha medo de apresentar bastante informação quando necessário.

Porém, organize-a com:

* tipografia;
* grupos;
* espaçamento;
* hierarquia;
* progressive disclosure.

Evite transformar tudo em cards gigantes.

Tabelas são bem-vindas.

---

# 83. DESKTOP COMO WORKSPACE

No desktop, aproveite bem o espaço disponível.

Telas como:

* pipeline;
* contatos;
* tarefas;
* relatórios;

devem parecer verdadeiros workspaces.

Evite layouts estreitos centralizados típicos de landing pages.

---

# 84. EXPERIÊNCIA PREMIUM

O resultado final deve transmitir a sensação de que poderia ser um SaaS comercializado profissionalmente.

Não quero algo com aparência de:

* projeto experimental;
* boilerplate;
* dashboard de template;
* sistema interno antigo.

Cada detalhe deve contribuir para uma sensação de produto finalizado.

---

# 85. INTEGRAÇÕES FUTURAS

Mesmo sem implementar integrações específicas agora, estruturar conceitualmente o produto para futuramente conectar:

* WhatsApp;
* e-mail;
* telefonia;
* calendários;
* formulários;
* anúncios;
* webhooks;
* plataformas externas.

Não criar dependências artificiais dessas integrações.

A experiência principal do CRM deve funcionar independentemente delas.

---

# 86. EXPERIÊNCIA DE CONFIGURAÇÃO DO PIPELINE

Usuário deve conseguir:

* criar pipeline;
* renomear;
* duplicar;
* arquivar;
* criar etapas;
* editar etapas;
* reorganizar etapas;
* definir probabilidade;
* definir comportamento de ganho/perda.

A configuração deve ser visual e intuitiva.

---

# 87. INDICADORES EM CONTEXTO

Não concentrar inteligência apenas na página de relatórios.

Exemplos:

No pipeline:

"R$ 240 mil nesta etapa."

No vendedor:

"74% da meta."

No negócio:

"12 dias nesta etapa."

No contato:

"Última interação há 5 dias."

No dashboard:

"8 negócios sem próxima atividade."

Levar informação até onde as decisões acontecem.

---

# 88. NOMENCLATURA

Utilizar linguagem comercial clara.

Evitar termos técnicos quando uma palavra simples puder explicar.

Manter nomenclatura consistente em todo o CRM.

---

# 89. AÇÕES IMPORTANTES

Ações frequentes devem estar aparentes.

Ações raras podem estar dentro de menus secundários.

Nunca esconder operações essenciais atrás de três menus diferentes.

---

# 90. POLIMENTO FINAL

Após implementar as funcionalidades principais, faça uma revisão completa do sistema.

Procure:

* páginas inconsistentes;
* espaçamento errado;
* estados faltando;
* formulários ruins;
* ações quebradas;
* telas pouco intuitivas;
* falta de feedback;
* informação duplicada;
* navegação desnecessária;
* nomenclatura inconsistente.

Ajuste tudo.

---

# 91. REVISÃO DE PRODUTO

Faça também uma revisão pensando como:

### Vendedor

"Eu conseguiria trabalhar oito horas por dia aqui?"

### Gestor comercial

"Eu consigo saber o que está acontecendo?"

### Administrador

"Eu consigo configurar minha operação?"

### Novo usuário

"Eu consigo entender o sistema sem treinamento?"

### Empresa SaaS

"Esse produto parece vendável?"

Se alguma resposta for não, ajuste a experiência.

---

# 92. DIREÇÃO FINAL

Não busque apenas completar uma checklist.

Quero que você pense no CRM como um produto único e conectado.

Cada tela precisa responder uma pergunta do usuário ou permitir que ele execute alguma ação útil.

O sistema deve ser:

**poderoso sem parecer complicado.**

**completo sem parecer inchado.**

**bonito sem sacrificar produtividade.**

**flexível sem sacrificar clareza.**

A prioridade máxima é criar uma experiência que um time comercial realmente gostaria de utilizar diariamente.

Antes de considerar o CRM concluído, navegue mentalmente por toda a jornada:

Lead entra

→ responsável recebe

→ vendedor entra em contato

→ lead é qualificado

→ oportunidade é criada

→ oportunidade percorre pipeline

→ atividades e tarefas são realizadas

→ proposta é criada

→ negociação acontece

→ negócio é ganho ou perdido

→ resultado aparece nos dashboards e relatórios

→ gestor consegue analisar performance

→ histórico permanece disponível.

Todo esse ciclo precisa fazer sentido de ponta a ponta.

Construa o CRM com essa visão.
