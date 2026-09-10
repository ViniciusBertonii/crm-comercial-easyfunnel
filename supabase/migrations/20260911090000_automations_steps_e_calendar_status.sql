-- `steps` nasce nullable: a conversão do grafo é feita na Task 9, e só depois
-- dela é que faz sentido exigir a coluna. `graph` NÃO é removida aqui.
alter table automations
  add column steps jsonb,
  add column graph_legacy jsonb,
  add column enrollment_rules jsonb not null default '{"reenroll": false, "max_active_per_record": 1}'::jsonb,
  add column timezone text not null default 'America/Sao_Paulo';

-- Preserva o formato antigo antes de qualquer conversão. O plano Supabase é o
-- Free, que não tem backup nenhum (sem PITR, sem snapshot): esta cópia é a
-- única volta que existe se a conversão estiver errada.
update automations set graph_legacy = graph where graph_legacy is null;

create type calendar_event_status as enum ('agendado', 'confirmado', 'realizado', 'cancelado', 'nao_compareceu');

alter table calendar_events
  add column status calendar_event_status not null default 'agendado';
-- NOTA (fim da Fase 9.1): a coluna existe e tem default, mas NADA escreve
-- nela ainda — não há UI nem RPC que mude o status de um compromisso. O
-- `.neq('status','cancelado')` do motor (`buscarProximoAgendamento`) é,
-- portanto, inerte hoje. Quem implementar o cancelamento de compromisso é
-- que torna os dois úteis.
