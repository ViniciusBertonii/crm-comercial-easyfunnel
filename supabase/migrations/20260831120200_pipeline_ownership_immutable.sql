-- supabase/migrations/20260831120200_pipeline_ownership_immutable.sql
--
-- Achado 4 da revisão final da Fase 2: as policies de UPDATE em pipelines/pipeline_stages
-- (20260830150400_pipeline_stage_type.sql) não têm trigger de ownership — um usuário membro de
-- duas organizações poderia, via chamada direta à API, reatribuir organization_id de um pipeline
-- ou pipeline_id de uma etapa para misturar dados entre organizações. Nenhuma tela do app faz
-- isso hoje (updateStageWithClient só aceita name/stage_type), mas a brecha fica aberta no banco
-- enquanto não houver um guard explícito.
create function public.prevent_pipeline_organization_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'Não é possível mudar a organização de um pipeline';
  end if;
  return new;
end;
$$;

create trigger pipelines_prevent_organization_change
  before update on pipelines
  for each row execute function public.prevent_pipeline_organization_change();

create function public.prevent_pipeline_stage_pipeline_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.pipeline_id is distinct from old.pipeline_id then
    raise exception 'Não é possível mudar o pipeline de uma etapa';
  end if;
  return new;
end;
$$;

create trigger pipeline_stages_prevent_pipeline_change
  before update on pipeline_stages
  for each row execute function public.prevent_pipeline_stage_pipeline_change();
