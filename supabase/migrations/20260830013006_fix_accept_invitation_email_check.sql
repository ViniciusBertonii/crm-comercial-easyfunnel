-- Fix privilege escalation in accept_invitation: the email check previously
-- compared the invitation's target email against profiles.email, a column
-- any user can overwrite via the profiles_update_self RLS policy. A user
-- could set their own profiles.email to match a pending invitation's target
-- email (invitations are readable by any org member) and then accept the
-- invitation to escalate their own membership role in that org.
--
-- Fix: compare against the verified JWT email claim (auth.jwt() ->> 'email'),
-- which the user cannot tamper with, instead of the mutable profiles.email
-- column. Everything else in the function is unchanged.
create or replace function public.accept_invitation(p_token uuid)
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

  if inv.email is distinct from (auth.jwt() ->> 'email') then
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

-- Missing indexes on hot RLS-check columns: user_organization_ids() (invoked
-- by every RLS policy in the schema) filters memberships by user_id, but the
-- only index on memberships is unique(organization_id, user_id) — leading
-- column organization_id can't serve a user_id predicate, so every RLS check
-- was a sequential scan. Also index invitations.token, looked up by
-- accept_invitation on every call.
create index if not exists memberships_user_id_idx on public.memberships (user_id);
create index if not exists invitations_token_idx on public.invitations (token);
