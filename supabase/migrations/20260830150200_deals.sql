create table deals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  title text not null,
  pipeline_id uuid not null references pipelines(id) on delete restrict,
  stage_id uuid not null references pipeline_stages(id) on delete restrict,
  contact_id uuid references contacts(id) on delete set null,
  company_id uuid references companies(id) on delete set null,
  value numeric,
  owner_id uuid references profiles(id),
  expected_close_date date,
  probability integer check (probability is null or (probability >= 0 and probability <= 100)),
  source text,
  loss_reason_id uuid references loss_reasons(id) on delete set null,
  closed_at timestamptz,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deals_contact_or_company_required check (contact_id is not null or company_id is not null)
);

create index deals_organization_id_idx on deals (organization_id);
create index deals_pipeline_id_idx on deals (pipeline_id);
create index deals_stage_id_idx on deals (stage_id);
create index deals_contact_id_idx on deals (contact_id);
create index deals_company_id_idx on deals (company_id);

alter table deals enable row level security;

create policy "deals_select_org" on deals
  for select using (organization_id in (select public.user_organization_ids()));
create policy "deals_insert_org" on deals
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "deals_update_org" on deals
  for update using (organization_id in (select public.user_organization_ids()));
create policy "deals_delete_org" on deals
  for delete using (organization_id in (select public.user_organization_ids()));
