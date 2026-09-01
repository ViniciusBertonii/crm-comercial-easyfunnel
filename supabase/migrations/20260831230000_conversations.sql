create type conversation_channel as enum
  ('whatsapp', 'email', 'sms', 'phone', 'instagram_dm', 'facebook_messenger', 'site_chat');
create type conversation_status as enum ('open', 'closed');
create type message_direction as enum ('inbound', 'outbound');

create table conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  lead_id uuid references leads(id) on delete cascade,
  contact_id uuid references contacts(id) on delete cascade,
  channel conversation_channel not null,
  status conversation_status not null default 'open',
  assignee_id uuid references profiles(id),
  last_message_at timestamptz,
  last_message_preview text,
  unread_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conversations_one_subject check (num_nonnulls(lead_id, contact_id) = 1)
);

create index conversations_organization_id_idx on conversations (organization_id);
create index conversations_contact_id_idx on conversations (contact_id);
create index conversations_lead_id_idx on conversations (lead_id);
create index conversations_assignee_id_idx on conversations (assignee_id);

create unique index conversations_contact_channel_uniq
  on conversations (organization_id, contact_id, channel) where contact_id is not null;
create unique index conversations_lead_channel_uniq
  on conversations (organization_id, lead_id, channel) where lead_id is not null;

alter table conversations enable row level security;

create policy "conversations_select_org" on conversations
  for select using (organization_id in (select public.user_organization_ids()));
create policy "conversations_insert_org" on conversations
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "conversations_update_org" on conversations
  for update using (organization_id in (select public.user_organization_ids()));
create policy "conversations_delete_org" on conversations
  for delete using (organization_id in (select public.user_organization_ids()));

-- A RLS só garante que o organization_id fornecido pertence a uma org do usuário — não que o
-- lead_id/contact_id apontado é dessa mesma org. Mesmo princípio de validate_note_record_ownership.
create function public.validate_conversation_subject_ownership()
returns trigger language plpgsql security definer set search_path = public as $$
declare actual_org_id uuid;
begin
  if new.contact_id is not null then
    select organization_id into actual_org_id from contacts where id = new.contact_id;
  elsif new.lead_id is not null then
    select organization_id into actual_org_id from leads where id = new.lead_id;
  end if;
  if actual_org_id is distinct from new.organization_id then
    raise exception 'Sujeito da conversa não pertence a esta organização';
  end if;
  return new;
end $$;

create trigger conversations_validate_subject_ownership
  before insert or update on conversations
  for each row execute function public.validate_conversation_subject_ownership();
