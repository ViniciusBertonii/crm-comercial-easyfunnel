-- Reaproveitada por todas as RPCs automation_* (Tasks 9-15): valida que o registro alvo pertence à
-- organização informada antes de qualquer escrita. É o único ponto de checagem de posse desta fase
-- — sem checagem de auth.uid()/membership, porque o chamador (o tick) não tem sessão de usuário.
create function public.assert_automation_record_ownership(
  p_record_type custom_field_entity, p_record_id uuid, p_organization_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  case p_record_type
    when 'lead' then
      if not exists (select 1 from leads where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Lead não pertence a esta organização';
      end if;
    when 'contact' then
      if not exists (select 1 from contacts where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Contato não pertence a esta organização';
      end if;
    when 'company' then
      if not exists (select 1 from companies where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Empresa não pertence a esta organização';
      end if;
    when 'deal' then
      if not exists (select 1 from deals where id = p_record_id and organization_id = p_organization_id) then
        raise exception 'Negócio não pertence a esta organização';
      end if;
  end case;
end;
$$;

create function public.automation_create_task(
  p_organization_id uuid, p_automation_id uuid, p_record_type custom_field_entity, p_record_id uuid,
  p_title text, p_type task_type, p_due_in_days integer, p_assignee_id uuid default null
) returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  new_task tasks;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  insert into tasks (organization_id, title, type, owner_id, due_date, lead_id, contact_id, company_id, deal_id)
  values (
    p_organization_id, p_title, p_type, p_assignee_id, (current_date + (p_due_in_days || ' days')::interval)::date,
    case when p_record_type = 'lead' then p_record_id end,
    case when p_record_type = 'contact' then p_record_id end,
    case when p_record_type = 'company' then p_record_id end,
    case when p_record_type = 'deal' then p_record_id end
  )
  returning * into new_task;

  return new_task;
end;
$$;
