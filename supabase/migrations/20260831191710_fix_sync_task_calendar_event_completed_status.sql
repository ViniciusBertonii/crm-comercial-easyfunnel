-- Achado 2 da revisão final da Fase 3: `sync_task_calendar_event` (20260831130300_calendar_events.sql)
-- fazia upsert do evento-espelho sempre que `new.due_date`/`new.due_time` não eram nulos, sem
-- olhar `new.status`. `complete_task` (20260831130500_complete_task.sql) deleta o evento-espelho
-- explicitamente ao concluir, mas não limpa due_date/due_time da tarefa — então qualquer
-- update/reschedule_task posterior numa tarefa já concluída (hoje inacessível pela UI, mas
-- possível via chamada direta à API) disparava o trigger de novo e reinseria o evento na Agenda,
-- mesmo a tarefa estando concluída. Mesmo padrão de correção de `create or replace function` já
-- usado em 20260831144529_fix_activity_source_task_ownership.sql.
create or replace function public.sync_task_calendar_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.due_date is not null and new.due_time is not null and new.status <> 'completed' then
    insert into calendar_events (organization_id, task_id, title, type, starts_at, owner_id)
    values (new.organization_id, new.id, new.title, new.type, (new.due_date + new.due_time), new.owner_id)
    on conflict (task_id) do update set
      title = excluded.title, type = excluded.type, starts_at = excluded.starts_at, owner_id = excluded.owner_id;
  else
    delete from calendar_events where task_id = new.id;
  end if;
  return new;
end;
$$;
