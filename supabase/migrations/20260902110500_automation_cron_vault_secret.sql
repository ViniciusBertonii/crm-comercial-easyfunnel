-- Fase 8.1 (Task 5): repontar o job automation-tick pra ler o secret do
-- Supabase Vault (vault.decrypted_secrets) em vez do GUC legível em texto
-- plano app.settings.automation_tick_secret.
--
-- Escopo redefinido: este CRM nunca teve um primeiro deploy em produção, então
-- não existe secret legado nenhum pra migrar agora — app.settings.automation_tick_url
-- e app.settings.automation_tick_secret estão null e o job automation-tick
-- (agendado pela migration 20260901011500_automation_cron.sql) falha a cada
-- minuto por design, conforme já documentado no README. Esta migration só
-- deixa o comando do job pronto pro dia do primeiro deploy real: nesse dia,
-- rode select vault.create_secret(...) e alter database ... set
-- app.settings.automation_tick_url = '...' (ver README) e então aplique esta
-- migration (se ainda não aplicada) via MCP apply_migration.
--
-- cron.schedule com o mesmo jobname de um job já existente atualiza o job em
-- vez de duplicá-lo — mesma função usada pela migration original.
select cron.schedule(
  'automation-tick',
  '* * * * *',
  $$
  select net.http_post(
    url := current_setting('app.settings.automation_tick_url', true),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-automation-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'automation_tick_secret')
    )
  );
  $$
);
