create type activity_event_type as enum (
  'created', 'owner_changed', 'tag_added', 'tag_removed', 'field_changed', 'status_changed', 'converted'
);

create table activity_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  record_type custom_field_entity not null,
  record_id uuid not null,
  event_type activity_event_type not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index activity_log_record_id_idx on activity_log (record_id, created_at desc);

alter table activity_log enable row level security;

create policy "activity_log_select_org" on activity_log
  for select using (organization_id in (select public.user_organization_ids()));

-- Nenhuma policy de insert/update/delete: só as funções de trigger abaixo (security definer,
-- dono da tabela) escrevem aqui. Clientes autenticados e anon não têm nenhum caminho de escrita.

create function public.log_lead_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.converted_contact_id is not null and old.converted_contact_id is null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'converted', jsonb_build_object('actor_id', auth.uid(), 'contact_id', new.converted_contact_id));
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  if new.status is distinct from old.status then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'lead', new.id, 'status_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.status, 'new_value', new.status));
  end if;

  return new;
end;
$$;

create trigger lead_activity_log
  after insert or update on leads
  for each row execute function public.log_lead_activity();

create function public.log_contact_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'contact', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  return new;
end;
$$;

create trigger contact_activity_log
  after insert or update on contacts
  for each row execute function public.log_contact_activity();

create function public.log_company_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'company', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  return new;
end;
$$;

create trigger company_activity_log
  after insert or update on companies
  for each row execute function public.log_company_activity();

create function public.log_lead_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from leads where id = new.lead_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'lead', new.lead_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from leads where id = old.lead_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'lead', old.lead_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger lead_tag_activity_log
  after insert or delete on lead_tags
  for each row execute function public.log_lead_tag_activity();

create function public.log_contact_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from contacts where id = new.contact_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'contact', new.contact_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from contacts where id = old.contact_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'contact', old.contact_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger contact_tag_activity_log
  after insert or delete on contact_tags
  for each row execute function public.log_contact_tag_activity();

create function public.log_company_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from companies where id = new.company_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'company', new.company_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from companies where id = old.company_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'company', old.company_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger company_tag_activity_log
  after insert or delete on company_tags
  for each row execute function public.log_company_tag_activity();
