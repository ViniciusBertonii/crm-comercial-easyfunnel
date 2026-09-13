-- Fase V.1: tema da interface escolhido por usuário (spec 2026-09-12, A.3).
-- Aditiva: nenhuma linha existente muda de significado; todos começam no escuro (padrão).
-- A escrita usa a policy "profiles_update_self" que já existe (id = auth.uid()).
alter table profiles
  add column ui_theme text not null default 'dark'
  check (ui_theme in ('dark', 'light'));
