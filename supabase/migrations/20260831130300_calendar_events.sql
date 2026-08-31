-- starts_at é `timestamp` SEM fuso horário, de propósito: é a concatenação literal de
-- due_date + due_time, tratada como texto local wall-clock. Nunca convertemos isso para
-- timestamptz/UTC em nenhum ponto do fluxo — essa conversão é exatamente a classe de bug que o
-- isOverdue do Kanban carregou desde a Fase 2 (Task 1 deste plano). Não existe conceito de fuso
-- horário por organização/usuário neste produto ainda, então a única forma segura de não
-- reintroduzir esse bug é nunca fazer essa conversão.
create table calendar_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  task_id uuid not null unique references tasks(id) on delete cascade,
  title text not null,
  type task_type not null,
  starts_at timestamp not null,
  owner_id uuid references profiles(id),
  created_at timestamptz not null default now()
);

create index calendar_events_organization_id_idx on calendar_events (organization_id);
create index calendar_events_starts_at_idx on calendar_events (starts_at);

alter table calendar_events enable row level security;

-- Só select: nenhuma policy de insert/update/delete. O único caminho de escrita é o trigger abaixo,
-- que roda como security definer (dono da tabela) — igual ao padrão já usado por activity_log.
create policy "calendar_events_select_org" on calendar_events
  for select using (organization_id in (select public.user_organization_ids()));

create function public.sync_task_calendar_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.due_date is not null and new.due_time is not null then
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

create trigger tasks_sync_calendar_event
  after insert or update on tasks
  for each row execute function public.sync_task_calendar_event();
