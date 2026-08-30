-- Quando um lead/contato/empresa é excluído e tem tags anexadas, o ON DELETE CASCADE das FKs de
-- lead_tags/contact_tags/company_tags dispara estes triggers num momento em que a linha pai já
-- não é visível para o SELECT abaixo (comportamento documentado do Postgres: a ação de cascade
-- roda como sub-comando após a linha pai já ter sido removida do heap). org_id vem NULL e o INSERT
-- em activity_log violava a constraint NOT NULL. Corrigido pulando o registro do evento nesse caso
-- específico — o registro pai inteiro está sendo excluído, então não há timeline para mostrar esse
-- evento de qualquer forma.

create or replace function public.log_lead_tag_activity()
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
  if org_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'lead', old.lead_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  end if;
  return old;
end;
$$;

create or replace function public.log_contact_tag_activity()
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
  if org_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'contact', old.contact_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  end if;
  return old;
end;
$$;

create or replace function public.log_company_tag_activity()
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
  if org_id is not null then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'company', old.company_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  end if;
  return old;
end;
$$;
