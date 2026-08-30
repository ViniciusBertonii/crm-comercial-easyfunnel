-- supabase/migrations/20260830140400_custom_fields.sql
create type custom_field_entity as enum ('lead', 'contact', 'company');
create type custom_field_type as enum (
  'text', 'textarea', 'number', 'currency', 'date', 'datetime',
  'checkbox', 'select', 'multiselect', 'phone', 'email', 'url'
);

create table custom_field_definitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  entity_type custom_field_entity not null,
  name text not null,
  field_type custom_field_type not null,
  options jsonb,
  required boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table custom_field_values (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  definition_id uuid not null references custom_field_definitions(id) on delete cascade,
  record_id uuid not null,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (definition_id, record_id)
);

create index custom_field_definitions_org_entity_idx on custom_field_definitions (organization_id, entity_type);
create index custom_field_values_record_id_idx on custom_field_values (record_id);

create function public.validate_custom_field_value()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  def custom_field_definitions;
begin
  select * into def from custom_field_definitions where id = new.definition_id;

  if def.organization_id is distinct from new.organization_id then
    raise exception 'Definição de campo personalizado não pertence a esta organização';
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

create trigger custom_field_values_validate
  before insert or update on custom_field_values
  for each row execute function public.validate_custom_field_value();

alter table custom_field_definitions enable row level security;
alter table custom_field_values enable row level security;

create policy "custom_field_definitions_select_org" on custom_field_definitions
  for select using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_definitions_insert_org" on custom_field_definitions
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "custom_field_definitions_update_org" on custom_field_definitions
  for update using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_definitions_delete_org" on custom_field_definitions
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "custom_field_values_select_org" on custom_field_values
  for select using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_values_insert_org" on custom_field_values
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "custom_field_values_update_org" on custom_field_values
  for update using (organization_id in (select public.user_organization_ids()));
create policy "custom_field_values_delete_org" on custom_field_values
  for delete using (organization_id in (select public.user_organization_ids()));
