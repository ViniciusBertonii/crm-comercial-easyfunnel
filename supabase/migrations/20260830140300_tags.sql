create table tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  color text not null default '#0f766e',
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table lead_tags (
  lead_id uuid not null references leads(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (lead_id, tag_id)
);

create table contact_tags (
  contact_id uuid not null references contacts(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (contact_id, tag_id)
);

create table company_tags (
  company_id uuid not null references companies(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  primary key (company_id, tag_id)
);

alter table tags enable row level security;
alter table lead_tags enable row level security;
alter table contact_tags enable row level security;
alter table company_tags enable row level security;

create policy "tags_select_org" on tags
  for select using (organization_id in (select public.user_organization_ids()));
create policy "tags_insert_org" on tags
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "tags_update_org" on tags
  for update using (organization_id in (select public.user_organization_ids()));
create policy "tags_delete_org" on tags
  for delete using (organization_id in (select public.user_organization_ids()));

create policy "lead_tags_select_org" on lead_tags
  for select using (lead_id in (select id from leads where organization_id in (select public.user_organization_ids())));
create policy "lead_tags_insert_org" on lead_tags
  for insert with check (lead_id in (select id from leads where organization_id in (select public.user_organization_ids())));
create policy "lead_tags_delete_org" on lead_tags
  for delete using (lead_id in (select id from leads where organization_id in (select public.user_organization_ids())));

create policy "contact_tags_select_org" on contact_tags
  for select using (contact_id in (select id from contacts where organization_id in (select public.user_organization_ids())));
create policy "contact_tags_insert_org" on contact_tags
  for insert with check (contact_id in (select id from contacts where organization_id in (select public.user_organization_ids())));
create policy "contact_tags_delete_org" on contact_tags
  for delete using (contact_id in (select id from contacts where organization_id in (select public.user_organization_ids())));

create policy "company_tags_select_org" on company_tags
  for select using (company_id in (select id from companies where organization_id in (select public.user_organization_ids())));
create policy "company_tags_insert_org" on company_tags
  for insert with check (company_id in (select id from companies where organization_id in (select public.user_organization_ids())));
create policy "company_tags_delete_org" on company_tags
  for delete using (company_id in (select id from companies where organization_id in (select public.user_organization_ids())));
