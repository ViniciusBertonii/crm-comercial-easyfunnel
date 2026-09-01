create function public.automation_reassign(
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

    -- for update trava a linha até o commit desta transação: duas execuções concorrentes do mesmo
    -- nó de round-robin não conseguem ler o mesmo last_assigned_index e atribuir o mesmo próximo
    -- membro duas vezes.
    select * into state_row from automation_round_robin_state
      where automation_id = p_automation_id and node_id = p_node_id for update;

    next_index := (state_row.last_assigned_index + 1) % array_length(p_member_ids, 1);
    target_user_id := p_member_ids[next_index + 1]; -- arrays do Postgres são 1-indexados

    update automation_round_robin_state set last_assigned_index = next_index
      where automation_id = p_automation_id and node_id = p_node_id;
  else
    raise exception 'Modo de atribuição inválido: %', p_mode;
  end if;

  case p_record_type
    when 'lead' then update leads set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'contact' then update contacts set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'company' then update companies set owner_id = target_user_id, updated_at = now() where id = p_record_id;
    when 'deal' then update deals set owner_id = target_user_id, updated_at = now() where id = p_record_id;
  end case;
end;
$$;

-- Mesmo motivo da Task 8: sem RLS/auth.uid() para proteger esta RPC, restringir o EXECUTE é a
-- fronteira de segurança contra chamada direta por um cliente autenticado comum.
revoke all on function public.automation_reassign(uuid, uuid, text, custom_field_entity, uuid, text, uuid, uuid[]) from public;
revoke all on function public.automation_reassign(uuid, uuid, text, custom_field_entity, uuid, text, uuid, uuid[]) from authenticated;
grant execute on function public.automation_reassign(uuid, uuid, text, custom_field_entity, uuid, text, uuid, uuid[]) to service_role;
