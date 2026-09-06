-- Achado da Task 18 (Fase 8.4, débito espalhado): a spec da Fase 5 previa que
-- `assignConversation` não deveria aceitar um responsável de outra organização, mas o teste que
-- provaria isso nunca foi escrito. `conversations_update_org` só valida que organization_id
-- pertence a uma org do usuário — nada valida que assignee_id é membro dessa organização. Ao
-- contrário de deals/leads/tasks (owner_id/p_assignee_id, fechados em 20260901011700 e
-- 20260830150210 para os casos que passam por RPC), conversations.assignee_id é escrito via
-- update direto de postgrest (assignConversationWithClient), então a única superfície de defesa
-- possível é um trigger de banco. Mesmo princípio de validate_conversation_subject_ownership.
create function public.validate_conversation_assignee_membership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.assignee_id is not null and not exists (
    select 1 from memberships where organization_id = new.organization_id and user_id = new.assignee_id
  ) then
    raise exception 'Responsável da conversa não é membro desta organização';
  end if;
  return new;
end;
$$;

create trigger conversations_validate_assignee_membership
  before insert or update on conversations
  for each row execute function public.validate_conversation_assignee_membership();
