create type pipeline_stage_type as enum ('open', 'won', 'lost');

alter table pipeline_stages add column stage_type pipeline_stage_type not null default 'open';

create policy "pipelines_update_org" on pipelines
  for update using (organization_id in (select public.user_organization_ids()));
create policy "pipelines_delete_org" on pipelines
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "pipeline_stages_update_org" on pipeline_stages
  for update using (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );
create policy "pipeline_stages_delete_org" on pipeline_stages
  for delete using (
    pipeline_id in (select id from pipelines where organization_id in (select public.user_organization_ids()))
  );

-- No máximo uma etapa "won" e uma "lost" por pipeline. "Exatamente uma" de cada é garantido no
-- momento da criação do pipeline pela Server Action (Task 9), que sempre envia as duas; esta
-- constraint de banco só impede corromper esse invariante depois de criado.
create function public.enforce_single_won_lost_stage()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  conflicting_id uuid;
begin
  if new.stage_type = 'open' then
    return new;
  end if;

  select id into conflicting_id
    from pipeline_stages
    where pipeline_id = new.pipeline_id and stage_type = new.stage_type and id is distinct from new.id
    limit 1;

  if conflicting_id is not null then
    raise exception 'Este pipeline já tem uma etapa do tipo "%"', new.stage_type;
  end if;

  return new;
end;
$$;

create trigger pipeline_stages_enforce_single_won_lost
  before insert or update on pipeline_stages
  for each row execute function public.enforce_single_won_lost_stage();

-- Bloqueia excluir um pipeline com negócios vinculados, com mensagem clara em vez do erro genérico
-- de violação de FK que `deals.pipeline_id ... on delete restrict` daria sozinho.
create function public.prevent_pipeline_delete_with_deals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from deals where pipeline_id = old.id) then
    raise exception 'Não é possível excluir um pipeline com negócios vinculados';
  end if;
  return old;
end;
$$;

create trigger pipelines_prevent_delete_with_deals
  before delete on pipelines
  for each row execute function public.prevent_pipeline_delete_with_deals();
