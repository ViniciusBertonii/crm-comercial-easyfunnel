-- supabase/migrations/20260831120100_prevent_delete_terminal_stage.sql
--
-- Achado 3 da revisão final da Fase 2: `enforce_single_won_lost_stage`
-- (20260830150400_pipeline_stage_type.sql) só garante NO MÁXIMO uma etapa "won"/"lost" por
-- pipeline — nunca impede excluir a única que existe, o que deixaria o pipeline sem forma de
-- fechar negócios. Decisão de design: etapas "won"/"lost" não podem ser excluídas por esta tela —
-- só etapas "open" podem. A estrutura de fechamento de um pipeline é definida na criação, não
-- editável depois.
create function public.prevent_delete_terminal_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.stage_type in ('won', 'lost') then
    raise exception 'Não é possível excluir a etapa de fechamento do pipeline';
  end if;
  return old;
end;
$$;

create trigger pipeline_stages_prevent_delete_terminal
  before delete on pipeline_stages
  for each row execute function public.prevent_delete_terminal_stage();
