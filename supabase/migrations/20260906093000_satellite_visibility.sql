-- Decisao da Fase 8.4: SO os espelhos diretos de dado de negocio herdam a visibilidade do pai.
-- Cobertas aqui: calendar_events (owner_id proprio), deal_stage_history (FK deal_id),
-- notes (polimorfico record_type + record_id).
--
-- NAO cobertas, deliberadamente:
--   activity_log  -- log de auditoria; uma trilha parcial e pior que uma org-wide.
--   conversations -- a inbox ja tem escopo proprio por papel desde a Fase 5 (defaultInboxFilter);
--   messages         sobrepor §39 exigiria rever aquele modelo inteiro.
-- Se uma revisao futura apontar essas 3 como lacuna, ver a secao "Nao-objetivos" da spec da 8.4
-- antes de mudar qualquer coisa -- e uma escolha, nao um esquecimento.

-- calendar_events: espelha title/owner_id de tasks via trigger sync_task_calendar_event.
-- Fecha o caso concreto da revisao da 8.3: tarefa escondida por scope='own' aparecia em /calendar.
drop policy "calendar_events_select_org" on calendar_events;
create policy "calendar_events_select_org" on calendar_events
  for select using (public.record_visible_to_current_user(organization_id, owner_id));

-- deal_stage_history: sem owner_id proprio, herda do negocio pai.
drop policy "deal_stage_history_select_org" on deal_stage_history;
create policy "deal_stage_history_select_org" on deal_stage_history
  for select using (
    exists (
      select 1 from deals d
      where d.id = deal_stage_history.deal_id
        and public.record_visible_to_current_user(d.organization_id, d.owner_id)
    )
  );

-- notes: vinculo polimorfico. O `case` cobre os 4 valores de custom_field_entity.
drop policy "notes_select_org" on notes;
create policy "notes_select_org" on notes
  for select using (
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

-- As policies de escrita de notes seguem org-scoped: quem enxerga o registro pai (pela policy de
-- select acima) e membro da organizacao pode anotar. O trigger validate_note_record_ownership
-- (Fase 1) continua sendo o que impede vincular nota a registro de outra organizacao.
