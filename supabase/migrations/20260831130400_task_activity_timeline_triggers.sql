create function public.log_task_created_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lead_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.lead_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  if new.contact_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.contact_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  if new.company_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.company_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  if new.deal_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.deal_id, 'task_created', jsonb_build_object('actor_id', auth.uid(), 'task_id', new.id, 'title', new.title, 'type', new.type, 'due_date', new.due_date, 'due_time', new.due_time));
  end if;

  return new;
end;
$$;

create trigger tasks_log_created
  after insert on tasks
  for each row execute function public.log_task_created_activity();

create function public.log_activity_logged()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lead_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.lead_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  if new.contact_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.contact_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  if new.company_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.company_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  if new.deal_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.deal_id, 'activity_logged', jsonb_build_object('actor_id', auth.uid(), 'activity_id', new.id, 'type', new.type, 'result', new.result, 'observations', new.observations));
  end if;

  return new;
end;
$$;

create trigger activities_log_created
  after insert on activities
  for each row execute function public.log_activity_logged();
