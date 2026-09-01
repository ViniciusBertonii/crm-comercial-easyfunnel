-- Fecha o gap: nenhuma trigger gravava 'field_changed' em activity_log (enum existe desde a Fase 1,
-- nunca usado). Dispara tanto para edições manuais quanto para automation_update_field abaixo —
-- automation_update_field seta automation.context antes do upsert, então a trigger de
-- enfileiramento (Task 7) sabe distinguir as duas origens.
create function public.log_custom_field_value_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  def custom_field_definitions;
begin
  select * into def from custom_field_definitions where id = new.definition_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (
    new.organization_id, def.entity_type, new.record_id, 'field_changed',
    jsonb_build_object('actor_id', auth.uid(), 'definition_id', new.definition_id, 'field_name', def.name, 'new_value', new.value)
  );
  return new;
end;
$$;

create trigger custom_field_values_log_activity
  after insert or update on custom_field_values
  for each row execute function public.log_custom_field_value_activity();

create function public.automation_update_field(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_field_key text, p_value jsonb, p_root_event_id uuid, p_depth integer
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_definition_id uuid;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  if left(p_field_key, 7) <> 'custom:' then
    raise exception 'Esta ação só atualiza campos personalizados (chave deve começar com "custom:")';
  end if;
  target_definition_id := substring(p_field_key from 8)::uuid;

  if not exists (
    select 1 from custom_field_definitions
    where id = target_definition_id and organization_id = p_organization_id and entity_type = p_record_type
  ) then
    raise exception 'Campo personalizado não pertence a esta organização ou não é do tipo de registro correto';
  end if;

  perform set_config(
    'automation.context', jsonb_build_object('root_event_id', p_root_event_id, 'depth', p_depth)::text, true
  );

  insert into custom_field_values (organization_id, definition_id, record_id, value)
  values (p_organization_id, target_definition_id, p_record_id, p_value)
  on conflict (definition_id, record_id) do update set value = excluded.value, updated_at = now();
end;
$$;

revoke all on function public.automation_update_field(uuid, uuid, custom_field_entity, uuid, text, jsonb, uuid, integer) from public;
revoke all on function public.automation_update_field(uuid, uuid, custom_field_entity, uuid, text, jsonb, uuid, integer) from authenticated;
revoke all on function public.automation_update_field(uuid, uuid, custom_field_entity, uuid, text, jsonb, uuid, integer) from anon;
grant execute on function public.automation_update_field(uuid, uuid, custom_field_entity, uuid, text, jsonb, uuid, integer) to service_role;
