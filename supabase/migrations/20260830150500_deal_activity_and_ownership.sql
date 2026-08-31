-- supabase/migrations/20260830150500_deal_activity_and_ownership.sql
--
-- validate_note_record_ownership e validate_custom_field_value continuam CASE (não IF/ELSIF): cada
-- uma está anexada a uma única tabela (notes / custom_field_values), então todo ramo referencia a
-- mesma coluna (new.record_id), que sempre existe — o gotcha do CASE só se aplica quando o MESMO
-- trigger roda em tabelas com colunas diferentes (caso de validate_tag_link_ownership).
create or replace function public.validate_note_record_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actual_org_id uuid;
begin
  actual_org_id := case new.record_type
    when 'lead' then (select organization_id from leads where id = new.record_id)
    when 'contact' then (select organization_id from contacts where id = new.record_id)
    when 'company' then (select organization_id from companies where id = new.record_id)
    when 'deal' then (select organization_id from deals where id = new.record_id)
  end;

  if actual_org_id is distinct from new.organization_id then
    raise exception 'Registro relacionado não pertence a esta organização';
  end if;

  return new;
end;
$$;

create or replace function public.validate_custom_field_value()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  def custom_field_definitions;
  record_org_id uuid;
begin
  select * into def from custom_field_definitions where id = new.definition_id;

  if def.organization_id is distinct from new.organization_id then
    raise exception 'Definição de campo personalizado não pertence a esta organização';
  end if;

  record_org_id := case def.entity_type
    when 'lead' then (select organization_id from leads where id = new.record_id)
    when 'contact' then (select organization_id from contacts where id = new.record_id)
    when 'company' then (select organization_id from companies where id = new.record_id)
    when 'deal' then (select organization_id from deals where id = new.record_id)
  end;

  if record_org_id is distinct from new.organization_id then
    raise exception 'Registro relacionado não pertence a esta organização';
  end if;

  case def.field_type
    when 'number', 'currency' then
      if jsonb_typeof(new.value) <> 'number' then
        raise exception 'Valor deve ser numérico para o campo "%"', def.name;
      end if;
    when 'checkbox' then
      if jsonb_typeof(new.value) <> 'boolean' then
        raise exception 'Valor deve ser verdadeiro/falso para o campo "%"', def.name;
      end if;
    when 'text', 'textarea', 'date', 'datetime', 'phone', 'email', 'url' then
      if jsonb_typeof(new.value) <> 'string' then
        raise exception 'Valor deve ser texto para o campo "%"', def.name;
      end if;
    when 'select' then
      if jsonb_typeof(new.value) <> 'string' then
        raise exception 'Valor deve ser texto para o campo "%"', def.name;
      end if;
      if def.options is not null and not exists (
        select 1 from jsonb_array_elements(def.options) opt
        where opt->>'value' = (new.value #>> '{}')
      ) then
        raise exception 'Valor "%" não é uma opção válida para o campo "%"', new.value, def.name;
      end if;
    when 'multiselect' then
      if jsonb_typeof(new.value) <> 'array' then
        raise exception 'Valor deve ser uma lista para o campo "%"', def.name;
      end if;
  end case;

  return new;
end;
$$;

create function public.log_deal_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if TG_OP = 'INSERT' then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'created', jsonb_build_object('actor_id', auth.uid()));
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'owner_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.owner_id, 'new_value', new.owner_id));
  end if;

  if new.stage_id is distinct from old.stage_id then
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (new.organization_id, 'deal', new.id, 'stage_changed', jsonb_build_object('actor_id', auth.uid(), 'old_value', old.stage_id, 'new_value', new.stage_id));
  end if;

  return new;
end;
$$;

create trigger deal_activity_log
  after insert or update on deals
  for each row execute function public.log_deal_activity();

create function public.log_deal_tag_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  org_id uuid;
begin
  if TG_OP = 'INSERT' then
    select organization_id into org_id from deals where id = new.deal_id;
    insert into activity_log (organization_id, record_type, record_id, event_type, payload)
    values (org_id, 'deal', new.deal_id, 'tag_added', jsonb_build_object('actor_id', auth.uid(), 'tag_id', new.tag_id));
    return new;
  end if;

  select organization_id into org_id from deals where id = old.deal_id;
  insert into activity_log (organization_id, record_type, record_id, event_type, payload)
  values (org_id, 'deal', old.deal_id, 'tag_removed', jsonb_build_object('actor_id', auth.uid(), 'tag_id', old.tag_id));
  return old;
end;
$$;

create trigger deal_tag_activity_log
  after insert or delete on deal_tags
  for each row execute function public.log_deal_tag_activity();
