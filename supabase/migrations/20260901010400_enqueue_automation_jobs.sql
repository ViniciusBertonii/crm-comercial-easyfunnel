create function public.enqueue_automation_jobs_from_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  matched automations;
  derived_trigger automation_trigger_type;
  automation_context jsonb;
  cascade_root uuid;
  cascade_depth integer;
begin
  -- Deriva o gatilho a partir de (record_type, event_type), incluindo deal_won/deal_lost a partir
  -- de new_stage_type (Task 6) — esses dois não são um event_type próprio.
  derived_trigger := case
    when new.record_type = 'lead' and new.event_type = 'created' then 'lead_created'
    when new.record_type = 'deal' and new.event_type = 'created' then 'deal_created'
    when new.record_type = 'deal' and new.event_type = 'stage_changed' and new.payload->>'new_stage_type' = 'won' then 'deal_won'
    when new.record_type = 'deal' and new.event_type = 'stage_changed' and new.payload->>'new_stage_type' = 'lost' then 'deal_lost'
    when new.record_type = 'deal' and new.event_type = 'stage_changed' then 'deal_stage_changed'
    when new.event_type = 'tag_added' then 'tag_added'
    when new.event_type = 'field_changed' then 'field_changed'
    when new.event_type = 'task_completed' then 'task_completed'
    else null
  end;

  if derived_trigger is null then
    return new;
  end if;

  -- Se a mudança que gerou este activity_log veio de uma ação de automação, as RPCs automation_*
  -- que correspondem a um evento do catálogo (Tasks 10-13) já setaram a variável de sessão
  -- automation.context via set_config(..., true) logo antes de escrever — escopada à transação da
  -- própria chamada RPC, some sozinha ao final. Propaga a árvore de cascata em vez de abrir uma
  -- nova; é isso que permite o limite de profundidade (Task 20) enxergar a cadeia inteira. Nenhuma
  -- das 5 funções de log de fases anteriores (log_deal_activity etc.) precisou mudar para isso —
  -- elas continuam gravando activity_log exatamente como sempre gravaram.
  automation_context := nullif(current_setting('automation.context', true), '')::jsonb;
  if automation_context is not null then
    cascade_root := (automation_context->>'root_event_id')::uuid;
    cascade_depth := (automation_context->>'depth')::integer + 1;
  else
    cascade_root := gen_random_uuid();
    cascade_depth := 0;
  end if;

  for matched in
    select * from automations
    where organization_id = new.organization_id
      and trigger_type = derived_trigger
      and is_active
      and (trigger_config->>'record_type' is null or trigger_config->>'record_type' = new.record_type::text)
  loop
    insert into automation_jobs (organization_id, automation_id, record_type, record_id, trigger_payload, depth, root_event_id)
    values (new.organization_id, matched.id, new.record_type, new.record_id, new.payload, cascade_depth, cascade_root);
  end loop;

  return new;
end;
$$;

create trigger activity_log_enqueue_automation_jobs
  after insert on activity_log
  for each row execute function public.enqueue_automation_jobs_from_activity();
