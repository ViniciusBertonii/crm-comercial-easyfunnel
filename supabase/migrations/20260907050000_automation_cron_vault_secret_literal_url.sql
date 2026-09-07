-- Substitui `20260902110500_automation_cron_vault_secret.sql`, que dependia do GUC
-- `app.settings.automation_tick_url` definido via `alter database postgres set ...`.
--
-- Descoberto no PRIMEIRO deploy real (2026-09-07): esse `alter database` exige superusuário e é
-- recusado com `42501: permission denied to set parameter` — o Supabase gerenciado não concede
-- esse papel nem via MCP nem pelo SQL Editor. A migration anterior, portanto, nunca poderia ser
-- completada como estava escrita: o job continuaria lendo `current_setting(...)` e recebendo null,
-- e as automações seguiriam mortas mesmo depois do deploy.
--
-- A URL não é segredo (é um endpoint público, protegido pelo header `x-automation-secret`, que a
-- própria rota valida devolvendo 401), então fica literal aqui. O secret continua vindo do Vault —
-- que é o ponto da migration original: ele nunca aparece em texto plano em `cron.job`, que é
-- legível por qualquer um com acesso ao banco.
--
-- GUARDA POR AMBIENTE: o job só é agendado onde o secret `automation_tick_secret` existe no Vault.
-- Sem ela, todo banco local (`supabase start`) passaria a chamar a URL de PRODUÇÃO a cada minuto —
-- rejeitado com 401, mas ainda assim uma máquina de dev batendo em produção sem motivo, sujando
-- log e gastando invocação. O secret é criado uma vez por projeto, fora do versionamento:
--
--   select vault.create_secret('<valor de AUTOMATION_CRON_SECRET>', 'automation_tick_secret', '...');
--
-- Para trocar o domínio depois (ex.: crm.easyfunnel.com.br), reaplique com a URL nova: o mesmo
-- `jobname` ATUALIZA o job existente em vez de duplicá-lo.
do $$
begin
  if exists (select 1 from vault.decrypted_secrets where name = 'automation_tick_secret') then
    perform cron.schedule(
      'automation-tick',
      '* * * * *',
      $job$
      select net.http_post(
        url := 'https://crm-easyfunnel.vercel.app/api/automations/tick',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-automation-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'automation_tick_secret')
        )
      );
      $job$
    );
  else
    -- Ambiente sem secret (dev local): garante que o job não fique agendado apontando pra produção.
    -- `cron.unschedule` levanta erro se o job não existe, daí o bloco de exceção.
    begin
      perform cron.unschedule('automation-tick');
    exception when others then
      null;
    end;
  end if;
end $$;
