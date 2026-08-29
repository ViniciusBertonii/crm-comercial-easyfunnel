create function public.user_organization_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id from public.memberships where user_id = auth.uid();
$$;

alter table organizations enable row level security;
alter table profiles enable row level security;
alter table memberships enable row level security;
alter table invitations enable row level security;

create policy "orgs_select_members" on organizations
  for select using (id in (select public.user_organization_ids()));

create policy "orgs_update_admin" on organizations
  for update using (
    id in (select organization_id from memberships where user_id = auth.uid() and role = 'admin')
  );

create policy "profiles_select_self" on profiles
  for select using (id = auth.uid());

create policy "profiles_select_teammates" on profiles
  for select using (
    id in (select user_id from memberships where organization_id in (select public.user_organization_ids()))
  );

create policy "profiles_update_self" on profiles
  for update using (id = auth.uid());

create policy "memberships_select_own_org" on memberships
  for select using (organization_id in (select public.user_organization_ids()));

create policy "invitations_select_own_org" on invitations
  for select using (organization_id in (select public.user_organization_ids()));

create function public.create_organization(org_name text, org_slug text)
returns organizations
language plpgsql
security definer
set search_path = public
as $$
declare
  new_org organizations;
begin
  insert into organizations (name, slug) values (org_name, org_slug)
  returning * into new_org;

  insert into memberships (organization_id, user_id, role)
  values (new_org.id, auth.uid(), 'admin');

  return new_org;
end;
$$;

revoke all on function public.create_organization(text, text) from public;
revoke execute on function public.create_organization(text, text) from anon;
grant execute on function public.create_organization(text, text) to authenticated;

create function public.create_invitation(p_organization_id uuid, p_email text, p_role membership_role)
returns invitations
language plpgsql
security definer
set search_path = public
as $$
declare
  new_invitation invitations;
  is_admin boolean;
begin
  select exists(
    select 1 from memberships
    where organization_id = p_organization_id and user_id = auth.uid() and role = 'admin'
  ) into is_admin;

  if not is_admin then
    raise exception 'Apenas administradores podem convidar membros';
  end if;

  insert into invitations (organization_id, email, role, invited_by)
  values (p_organization_id, p_email, p_role, auth.uid())
  returning * into new_invitation;

  return new_invitation;
end;
$$;

revoke all on function public.create_invitation(uuid, text, membership_role) from public;
revoke execute on function public.create_invitation(uuid, text, membership_role) from anon;
grant execute on function public.create_invitation(uuid, text, membership_role) to authenticated;

create function public.accept_invitation(p_token uuid)
returns memberships
language plpgsql
security definer
set search_path = public
as $$
declare
  inv invitations;
  new_membership memberships;
begin
  select * into inv from invitations
    where token = p_token and status = 'pending' and expires_at > now();

  if not found then
    raise exception 'Convite inválido ou expirado';
  end if;

  if inv.email is distinct from (select email from profiles where id = auth.uid()) then
    raise exception 'Este convite foi enviado para outro e-mail';
  end if;

  insert into memberships (organization_id, user_id, role)
  values (inv.organization_id, auth.uid(), inv.role)
  on conflict (organization_id, user_id) do update set role = excluded.role
  returning * into new_membership;

  update invitations set status = 'accepted' where id = inv.id;

  return new_membership;
end;
$$;

revoke all on function public.accept_invitation(uuid) from public;
revoke execute on function public.accept_invitation(uuid) from anon;
grant execute on function public.accept_invitation(uuid) to authenticated;
