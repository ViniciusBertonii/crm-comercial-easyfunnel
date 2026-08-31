create type task_type as enum ('call', 'whatsapp', 'email', 'meeting', 'follow_up', 'general', 'other');
create type task_priority as enum ('low', 'medium', 'high');
create type task_status as enum ('pending', 'completed');

create table tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  title text not null,
  type task_type not null default 'general',
  owner_id uuid references profiles(id),
  lead_id uuid references leads(id) on delete set null,
  contact_id uuid references contacts(id) on delete set null,
  company_id uuid references companies(id) on delete set null,
  deal_id uuid references deals(id) on delete set null,
  due_date date,
  due_time time,
  priority task_priority not null default 'medium',
  description text,
  status task_status not null default 'pending',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_organization_id_idx on tasks (organization_id);
create index tasks_owner_id_idx on tasks (owner_id);
create index tasks_lead_id_idx on tasks (lead_id);
create index tasks_contact_id_idx on tasks (contact_id);
create index tasks_company_id_idx on tasks (company_id);
create index tasks_deal_id_idx on tasks (deal_id);
create index tasks_due_date_idx on tasks (due_date);

alter table tasks enable row level security;

create policy "tasks_select_org" on tasks
  for select using (organization_id in (select public.user_organization_ids()));
create policy "tasks_insert_org" on tasks
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "tasks_update_org" on tasks
  for update using (organization_id in (select public.user_organization_ids()));
create policy "tasks_delete_org" on tasks
  for delete using (organization_id in (select public.user_organization_ids()));

-- Mesmo padrão de validate_deal_ownership (Fase 2, 20260830150210): a RLS só cobre o organization_id
-- do próprio registro, nunca o lado das FKs para outras entidades organization-scoped. Blocos `if`
-- independentes (não elsif): uma tarefa pode ter contact_id E deal_id preenchidos ao mesmo tempo.
create function public.validate_task_ownership()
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

create trigger tasks_validate_ownership
  before insert or update on tasks
  for each row execute function public.validate_task_ownership();
