create function public.complete_task(
  p_task_id uuid,
  p_activity_result text default null,
  p_activity_observations text default null
)
returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  src tasks;
  is_member boolean;
  updated_task tasks;
  mapped_type activity_type;
begin
  select * into src from tasks where id = p_task_id for update;

  if not found then
    raise exception 'Tarefa não encontrada';
  end if;

  select exists(
    select 1 from memberships where organization_id = src.organization_id and user_id = auth.uid()
  ) into is_member;

  if not is_member then
    raise exception 'Você não tem acesso a esta tarefa';
  end if;

  update tasks set status = 'completed', completed_at = now(), updated_at = now()
  where id = p_task_id
  returning * into updated_task;

  -- Remoção explícita, não deixada para o trigger de espelho (Task 5): concluir não
  -- necessariamente muda due_date/due_time, então o trigger AFTER UPDATE poderia não disparar a
  -- remoção sozinho. Rodar depois do update acima garante que este delete vence qualquer upsert
  -- que o trigger tenha feito na mesma instrução de update.
  delete from calendar_events where task_id = p_task_id;

  if p_activity_result is not null or p_activity_observations is not null then
    mapped_type := case src.type
      when 'call' then 'call'::activity_type
      when 'whatsapp' then 'message'::activity_type
      when 'email' then 'email'::activity_type
      when 'meeting' then 'meeting'::activity_type
      when 'follow_up' then 'follow_up'::activity_type
      else 'custom'::activity_type
    end;

    insert into activities (
      organization_id, type, occurred_at, owner_id, lead_id, contact_id, company_id, deal_id,
      result, observations, source_task_id
    ) values (
      src.organization_id, mapped_type, now(), src.owner_id, src.lead_id, src.contact_id, src.company_id, src.deal_id,
      p_activity_result, p_activity_observations, src.id
    );
  end if;

  if src.lead_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'lead', src.lead_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.contact_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'contact', src.contact_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.company_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'company', src.company_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  if src.deal_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (src.organization_id, 'deal', src.deal_id, 'task_completed', jsonb_build_object('actor_id', auth.uid(), 'task_id', src.id, 'title', src.title));
  end if;

  return updated_task;
end;
$$;

revoke all on function public.complete_task(uuid, text, text) from public;
revoke execute on function public.complete_task(uuid, text, text) from anon;
grant execute on function public.complete_task(uuid, text, text) to authenticated;
