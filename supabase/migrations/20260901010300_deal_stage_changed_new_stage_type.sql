-- A trigger de enfileiramento de automações (Task 8) precisa saber, sem outra consulta, se a nova
-- etapa é 'won'/'lost' para derivar os gatilhos deal_won/deal_lost — sem isso teria que voltar ao
-- banco a cada evento só para essa checagem.
create or replace function public.log_deal_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_stage_type pipeline_stage_type;
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  if new.stage_id is distinct from old.stage_id then
    select stage_type into new_stage_type from pipeline_stages where id = new.stage_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (
      new.organization_id, 'deal', new.id, 'stage_changed',
      jsonb_build_object('actor_id', auth.uid(), 'old_value', old.stage_id, 'new_value', new.stage_id, 'new_stage_type', new_stage_type)
    );
  end if;

  return new;
end;
$$;
