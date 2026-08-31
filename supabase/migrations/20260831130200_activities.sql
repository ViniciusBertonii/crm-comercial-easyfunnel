create type activity_type as enum ('call', 'meeting', 'message', 'email', 'note', 'follow_up', 'custom');

create table activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  type activity_type not null,
  occurred_at timestamptz not null default now(),
  owner_id uuid references profiles(id),
  lead_id uuid references leads(id) on delete set null,
  contact_id uuid references contacts(id) on delete set null,
  company_id uuid references companies(id) on delete set null,
  deal_id uuid references deals(id) on delete set null,
  result text,
  observations text,
  source_task_id uuid references tasks(id) on delete set null,
  created_at timestamptz not null default now()
);

create index activities_organization_id_idx on activities (organization_id);
create index activities_lead_id_idx on activities (lead_id);
create index activities_contact_id_idx on activities (contact_id);
create index activities_company_id_idx on activities (company_id);
create index activities_deal_id_idx on activities (deal_id);

alter table activities enable row level security;

create policy "activities_select_org" on activities
  for select using (organization_id in (select public.user_organization_ids()));
create policy "activities_insert_org" on activities
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "activities_update_org" on activities
  for update using (organization_id in (select public.user_organization_ids()));
create policy "activities_delete_org" on activities
  for delete using (organization_id in (select public.user_organization_ids()));

create function public.validate_activity_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  lead_org_id uuid;
  contact_org_id uuid;
  company_org_id uuid;
  deal_org_id uuid;
begin
  if new.lead_id is not null then
    select organization_id into lead_org_id from leads where id = new.lead_id;
    if lead_org_id is distinct from new.organization_id then
      raise exception 'Lead não pertence a esta organização';
    end if;
  end if;

  if new.contact_id is not null then
    select organization_id into contact_org_id from contacts where id = new.contact_id;
    if contact_org_id is distinct from new.organization_id then
      raise exception 'Contato não pertence a esta organização';
    end if;
  end if;

  if new.company_id is not null then
    select organization_id into company_org_id from companies where id = new.company_id;
    if company_org_id is distinct from new.organization_id then
      raise exception 'Empresa não pertence a esta organização';
    end if;
  end if;

  if new.deal_id is not null then
    select organization_id into deal_org_id from deals where id = new.deal_id;
    if deal_org_id is distinct from new.organization_id then
      raise exception 'Negócio não pertence a esta organização';
    end if;
  end if;

  return new;
end;
$$;

create trigger activities_validate_ownership
  before insert or update on activities
  for each row execute function public.validate_activity_ownership();
