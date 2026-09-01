create table notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  recipient_id uuid not null references profiles(id),
  type notification_type not null,
  title text not null,
  body text,
  link_record_type custom_field_entity,
  link_record_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_recipient_unread_idx on notifications (recipient_id, is_read, created_at desc);

alter table notifications enable row level security;

-- Diferente do padrão "_org" do resto do projeto: cada usuário só vê/edita as próprias
-- notificações, não as de toda a organização (mesmo destinatário-específico do padrão de RLS de
-- profiles). Sem policy de insert/delete — toda escrita é via RPC SECURITY DEFINER
-- (automation_create_alert, Task 16, e o trigger de Task 17), mesmo princípio de
-- organizations/invitations documentado no CLAUDE.md.
create policy "notifications_select_own" on notifications
  for select using (recipient_id = auth.uid());
create policy "notifications_update_own" on notifications
  for update using (recipient_id = auth.uid());
