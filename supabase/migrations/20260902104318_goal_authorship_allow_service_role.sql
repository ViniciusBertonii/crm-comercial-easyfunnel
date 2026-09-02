-- enforce_goal_authorship: tolera contexto sem usuário logado (service role / seed /
-- migrações), onde auth.uid() é null. Nesse caso não há ator para autorizar — a
-- escrita já passou pelo service role (RLS desativado) — então liberamos direto.
-- Quando há um usuário logado, a checagem de papel admin/gestor + validação de
-- team_id/user_id continua idêntica.
create or replace function public.enforce_goal_authorship()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role membership_role;
  row_org uuid;
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  row_org := coalesce(new.organization_id, old.organization_id);
  select role into actor_role from memberships
    where organization_id = row_org and user_id = auth.uid();
  if actor_role is null or actor_role not in ('admin', 'gestor') then
    raise exception 'Apenas administradores e gestores podem gerenciar metas';
  end if;

  if TG_OP <> 'DELETE' then
    if new.team_id is not null and not exists (
      select 1 from teams where id = new.team_id and organization_id = new.organization_id
    ) then
      raise exception 'Equipe não pertence a esta organização';
    end if;
    if new.user_id is not null and not exists (
      select 1 from memberships where user_id = new.user_id and organization_id = new.organization_id
    ) then
      raise exception 'Usuário não pertence a esta organização';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;
