create table messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  direction message_direction not null,
  body text not null,
  author_id uuid references profiles(id),
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index messages_conversation_id_sent_at_idx on messages (conversation_id, sent_at);
create index messages_organization_id_idx on messages (organization_id);

alter table messages enable row level security;

create policy "messages_select_org" on messages
  for select using (organization_id in (select public.user_organization_ids()));
create policy "messages_insert_org" on messages
  for insert with check (organization_id in (select public.user_organization_ids()));
create policy "messages_update_org" on messages
  for update using (organization_id in (select public.user_organization_ids()));
create policy "messages_delete_org" on messages
  for delete using (organization_id in (select public.user_organization_ids()));

-- conversation_id tem de ser de uma conversa da mesma organização (a RLS sozinha não garante isso).
create function public.validate_message_conversation_ownership()
returns trigger language plpgsql security definer set search_path = public as $$
declare conv_org_id uuid;
begin
  select organization_id into conv_org_id from conversations where id = new.conversation_id;
  if conv_org_id is distinct from new.organization_id then
    raise exception 'Conversa não pertence a esta organização';
  end if;
  return new;
end $$;

create trigger messages_validate_conversation_ownership
  before insert or update on messages
  for each row execute function public.validate_message_conversation_ownership();

-- Estado derivado na conversa-pai (mesmo espírito dos triggers de sync task<->calendar_event).
create function public.sync_conversation_on_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conversations set
    last_message_at = greatest(coalesce(last_message_at, new.sent_at), new.sent_at),
    last_message_preview = left(new.body, 140),
    unread_count = case when new.direction = 'inbound' then unread_count + 1 else unread_count end,
    updated_at = now()
  where id = new.conversation_id;
  return new;
end $$;

create trigger messages_sync_conversation
  after insert on messages
  for each row execute function public.sync_conversation_on_message();
