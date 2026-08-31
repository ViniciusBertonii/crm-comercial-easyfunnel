create table deal_tags (
  deal_id uuid not null references deals(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (deal_id, tag_id)
);

alter table deal_tags enable row level security;

create policy "deal_tags_select_org" on deal_tags
  for select using (deal_id in (select id from deals where organization_id in (select public.user_organization_ids())));
create policy "deal_tags_insert_org" on deal_tags
  for insert with check (deal_id in (select id from deals where organization_id in (select public.user_organization_ids())));
create policy "deal_tags_delete_org" on deal_tags
  for delete using (deal_id in (select id from deals where organization_id in (select public.user_organization_ids())));

-- Estende validate_tag_link_ownership (20260830141000) com o ramo de deal_tags. Continua IF/ELSIF,
-- pelo mesmo motivo documentado ali: um CASE prepararia o ramo `new.deal_id` mesmo ao rodar em
-- lead_tags/contact_tags/company_tags, que não têm essa coluna, e quebraria nessas tabelas.
create or replace function public.validate_tag_link_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  entity_org_id uuid;
  tag_org_id uuid;
begin
  if TG_TABLE_NAME = 'lead_tags' then
    select organization_id into entity_org_id from leads where id = new.lead_id;
  elsif TG_TABLE_NAME = 'contact_tags' then
    select organization_id into entity_org_id from contacts where id = new.contact_id;
  elsif TG_TABLE_NAME = 'company_tags' then
    select organization_id into entity_org_id from companies where id = new.company_id;
  elsif TG_TABLE_NAME = 'deal_tags' then
    select organization_id into entity_org_id from deals where id = new.deal_id;
  end if;

  select organization_id into tag_org_id from tags where id = new.tag_id;

  if tag_org_id is distinct from entity_org_id then
    raise exception 'A tag não pertence à mesma organização do registro';
  end if;

  return new;
end;
$$;

create trigger deal_tags_validate_ownership
  before insert or update on deal_tags
  for each row execute function public.validate_tag_link_ownership();
