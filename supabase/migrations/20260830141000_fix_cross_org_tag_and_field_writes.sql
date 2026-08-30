-- supabase/migrations/20260830141000_fix_cross_org_tag_and_field_writes.sql
--
-- Duas escritas entre organizações continuavam possíveis mesmo com a RLS ligada, porque cada
-- policy/trigger só validava um dos dois lados da relação. `validate_note_record_ownership`
-- (20260830140500_notes.sql) já faz a checagem certa para notas; aqui a mesma forma é aplicada
-- às tags e aos valores de campo personalizado.
--
-- 1) Tabelas de junção de tags: as policies de INSERT validam que o lead/contato/empresa pertence
--    a uma organização do usuário, mas nunca olham o `tag_id`. Um usuário membro das organizações
--    A e B podia anexar uma tag da organização A a um lead da organização B.
--
-- 2) `validate_custom_field_value`: valida a organização da definição contra o `organization_id`
--    da linha nova, mas não valida o `record_id` — a linha de valor podia apontar para um
--    registro de outra organização (mesmo furo que o trigger de notas fecha).

create function public.validate_tag_link_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  entity_org_id uuid;
  tag_org_id uuid;
begin
  -- IF/ELSIF, e não CASE: numa expressão CASE o plpgsql prepara os planos de todos os ramos de
  -- uma vez, e o ramo de contact_tags referenciando new.contact_id quebra ("record new has no
  -- field contact_id") quando o trigger roda em lead_tags. Com IF/ELSIF cada ramo só é planejado
  -- na primeira vez que executa, então cada tabela só planeja o ramo que é dela.
  if TG_TABLE_NAME = 'lead_tags' then
    select organization_id into entity_org_id from leads where id = new.lead_id;
  elsif TG_TABLE_NAME = 'contact_tags' then
    select organization_id into entity_org_id from contacts where id = new.contact_id;
  elsif TG_TABLE_NAME = 'company_tags' then
    select organization_id into entity_org_id from companies where id = new.company_id;
  end if;

  select organization_id into tag_org_id from tags where id = new.tag_id;

  if tag_org_id is distinct from entity_org_id then
    raise exception 'A tag não pertence à mesma organização do registro';
  end if;

  return new;
end;
$$;

create trigger lead_tags_validate_ownership
  before insert or update on lead_tags
  for each row execute function public.validate_tag_link_ownership();

create trigger contact_tags_validate_ownership
  before insert or update on contact_tags
  for each row execute function public.validate_tag_link_ownership();

create trigger company_tags_validate_ownership
  before insert or update on company_tags
  for each row execute function public.validate_tag_link_ownership();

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

  -- O registro apontado por record_id tem que ser da mesma organização do valor. Sem isso, um
  -- membro da organização A podia gravar um valor com o organization_id dele mas record_id de um
  -- registro de outra organização (mesma checagem de validate_note_record_ownership).
  record_org_id := case def.entity_type
    when 'lead' then (select organization_id from leads where id = new.record_id)
    when 'contact' then (select organization_id from contacts where id = new.record_id)
    when 'company' then (select organization_id from companies where id = new.record_id)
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
