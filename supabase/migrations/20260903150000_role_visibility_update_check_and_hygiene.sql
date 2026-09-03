-- Fix: reassigning owner_id outside the caller's own visibility scope must not fail —
-- USING (record_visible_to_current_user) still gates which rows can be targeted for update,
-- but WITH CHECK only needs to confirm the row stays in the caller's organization.
alter policy "deals_update_org" on deals with check (organization_id in (select public.user_organization_ids()));
alter policy "contacts_update_org" on contacts with check (organization_id in (select public.user_organization_ids()));
alter policy "companies_update_org" on companies with check (organization_id in (select public.user_organization_ids()));
alter policy "tasks_update_org" on tasks with check (organization_id in (select public.user_organization_ids()));
alter policy "activities_update_org" on activities with check (organization_id in (select public.user_organization_ids()));

-- Hygiene: match the grant convention already used elsewhere (e.g. reschedule_task) — the
-- function only ever answers about the caller's own visibility, so anon never needed access.
revoke all on function public.record_visible_to_current_user(uuid, uuid) from public;
revoke execute on function public.record_visible_to_current_user(uuid, uuid) from anon;
grant execute on function public.record_visible_to_current_user(uuid, uuid) to authenticated;

-- Enforce "at most one pipeline favorite per user per org" at the DB level (the app already
-- clears the old favorite before setting a new one, but this closes the race/multi-tab gap).
create unique index favorites_one_pipeline_per_user on favorites (organization_id, user_id) where entity_type = 'pipeline';
