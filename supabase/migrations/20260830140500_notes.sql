-- supabase/migrations/20260830140500_notes.sql
create table notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  record_type custom_field_entity not null,
  record_id uuid not null,
  author_id uuid not null references profiles(id),
  content text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index notes_record_id_idx on notes (record_id);

alter table notes enable row level security;

create policy "notes_select_org" on notes
  for select using (organization_id in (select public.user_organization_ids()));
create policy "notes_insert_org" on notes
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "notes_update_org" on notes
  for update using (organization_id in (select public.user_organization_ids()));
create policy "notes_delete_org" on notes
  for delete using (organization_id in (select public.user_organization_ids()));

-- A RLS acima só garante que o organization_id fornecido pelo cliente pertence a uma organização
-- do usuário — não que esse organization_id realmente corresponde ao lead/contato/empresa apontado
-- por record_id. Sem essa checagem, um membro da organização A poderia inserir uma nota com
-- organization_id da própria organização mas record_id de um registro de outra organização (se
-- conhecesse o UUID), associando indevidamente as duas. Mesmo princípio já usado nas tabelas de
-- junção de tags (Task 4): derivar a validação da relação real, não confiar só na coluna fornecida
-- pelo cliente.
create function public.validate_note_record_ownership()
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
  end;

  if actual_org_id is distinct from new.organization_id then
    raise exception 'Registro relacionado não pertence a esta organização';
  end if;

  return new;
end;
$$;

create trigger notes_validate_record_ownership
  before insert or update on notes
  for each row execute function public.validate_note_record_ownership();
