create function public.reschedule_task(p_task_id uuid, p_due_date date, p_due_time time default null)
returns tasks
language plpgsql
security definer
set search_path = public
as $$
declare
  src tasks;
  is_member boolean;
  updated_task tasks;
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

  update tasks set due_date = p_due_date, due_time = p_due_time, updated_at = now()
  where id = p_task_id
  returning * into updated_task;

  return updated_task;
end;
$$;

revoke all on function public.reschedule_task(uuid, date, time) from public;
revoke execute on function public.reschedule_task(uuid, date, time) from anon;
grant execute on function public.reschedule_task(uuid, date, time) to authenticated;
