-- Achado 3 (Minor) da fix wave final da 8.4: `notes_select_org` já herda a visibilidade do
-- registro pai (Task 9 / migration satellite_visibility), mas `notes_update_org` e
-- `notes_delete_org` continuavam com o predicado antigo, org-wide
-- (`organization_id in (select public.user_organization_ids())`). Hoje o efeito prático é
-- neutralizado por acidente: `src/server/notes.ts` sempre faz `.select()` no update/delete, e o
-- `RETURNING` reaplica a policy de SELECT, abortando a statement com 42501 antes de qualquer
-- escrita indevida chegar a se consumar. Mas se um caminho futuro escrever sem `.select()`, um
-- vendedor com `scope='own'` conseguiria editar ou apagar uma nota de um registro que ele não
-- pode nem ler. Esta migration espelha exatamente o mesmo predicado de `notes_select_org` (o
-- `case` sobre os 4 valores de `custom_field_entity`) em `notes_update_org` e `notes_delete_org`.
--
-- Aplicada via MCP `apply_migration` (project_id gdcfkwbuturwrxqbrmee) — o Postgres atribuiu a
-- versão 20260906191120, usada como timestamp deste arquivo para bater com o que está no banco.

drop policy "notes_update_org" on notes;
create policy "notes_update_org" on notes
  for update using (
    case notes.record_type
      when 'lead' then exists (
        select 1 from leads l where l.id = notes.record_id
          and public.record_visible_to_current_user(l.organization_id, l.owner_id))
      when 'contact' then exists (
        select 1 from contacts c where c.id = notes.record_id
          and public.record_visible_to_current_user(c.organization_id, c.owner_id))
      when 'company' then exists (
        select 1 from companies co where co.id = notes.record_id
          and public.record_visible_to_current_user(co.organization_id, co.owner_id))
      when 'deal' then exists (
        select 1 from deals d where d.id = notes.record_id
          and public.record_visible_to_current_user(d.organization_id, d.owner_id))
    end
  );

drop policy "notes_delete_org" on notes;
create policy "notes_delete_org" on notes
  for delete using (
    case notes.record_type
      when 'lead' then exists (
        select 1 from leads l where l.id = notes.record_id
          and public.record_visible_to_current_user(l.organization_id, l.owner_id))
      when 'contact' then exists (
        select 1 from contacts c where c.id = notes.record_id
          and public.record_visible_to_current_user(c.organization_id, c.owner_id))
      when 'company' then exists (
        select 1 from companies co where co.id = notes.record_id
          and public.record_visible_to_current_user(co.organization_id, co.owner_id))
      when 'deal' then exists (
        select 1 from deals d where d.id = notes.record_id
          and public.record_visible_to_current_user(d.organization_id, d.owner_id))
    end
  );
