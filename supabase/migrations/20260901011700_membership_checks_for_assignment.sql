-- Corrige I1 da revisão final: nenhum destes 3 pontos validava que o usuário sendo atribuído
-- (owner_id de deals/leads, p_user_id/p_member_ids de automation_reassign, p_assignee_id de
-- automation_create_task) é membro da organização do registro — permitindo que um usuário setasse
-- owner_id pra um UUID de outra organização e a notificação atravessasse a fronteira de tenant.
-- automation_create_alert já fazia essa checagem corretamente (validando p_recipient_id contra
-- memberships) — as 3 funções abaixo passam a seguir o mesmo padrão.

create or replace function public.notify_assigned_to_record()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_id is distinct from old.owner_id
     and new.owner_id is not null
     and new.owner_id is distinct from auth.uid()
     and exists (
       select 1 from memberships where organization_id = new.organization_id and user_id = new.owner_id
     ) then
    insert into notifications (organization_id, recipient_id, type, title, link_record_type, link_record_id)
    values (
      new.organization_id, new.owner_id, 'assigned_to_record', 'Você foi atribuído a um registro',
      TG_ARGV[0]::custom_field_entity, new.id
    );
  end if;
  return new;
end;
$$;

create or replace function public.automation_reassign(
  p_organization_id uuid, p_automation_id uuid, p_node_id text,
  p_record_type custom_field_entity, p_record_id uuid,
  p_mode text, p_user_id uuid default null, p_member_ids uuid[] default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  target_user_id uuid;
  state_row automation_round_robin_state;
  next_index integer;
begin
  perform public.assert_automation_record_ownership(p_record_type, p_record_id, p_organization_id);

  if p_mode = 'fixed' then
    if p_user_id is null then
      raise exception 'Usuário fixo não informado para a ação de atribuição';
    end if;
    target_user_id := p_user_id;
  elsif p_mode = 'round_robin' then
    if p_member_ids is null or array_length(p_member_ids, 1) is null or array_length(p_member_ids, 1) = 0 then
      raise exception 'Lista de membros do round-robin está vazia';
    end if;

    insert into automation_round_robin_state (automation_id, node_id, last_assigned_index)
    values (p_automation_id, p_node_id, -1)
    on conflict (automation_id, node_id) do nothing;

    select * into state_row from automation_round_robin_state
      where automation_id = p_automation_id and node_id = p_node_id for update;

    next_index := (state_row.last_assigned_index + 1) % array_length(p_member_ids, 1);
    target_user_id := p_member_ids[next_index + 1];

    update automation_round_robin_state set last_assigned_index = next_index
      where automation_id = p_automation_id and node_id = p_node_id;
  else
    raise exception 'Modo de atribuição inválido: %', p_mode;
  end if;

  if not exists (
    select 1 from memberships where organization_id = p_organization_id and user_id = target_user_id
  ) then
    raise exception 'Usuário atribuído não é membro desta organização';
  end if;

  case p_record_type
    when 'lead' then update leads set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'contact' then update contacts set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'company' then update companies set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'deal' then update deals set owner_id = target_user_id, updated_at = now() where id = p_record_id;
  end case;
end;
$$;

create or replace function public.automation_create_task(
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

  if p_assignee_id is not null and not exists (
    select 1 from memberships where organization_id = p_organization_id and user_id = p_assignee_id
  ) then
    raise exception 'Responsável atribuído não é membro desta organização';
  end if;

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
