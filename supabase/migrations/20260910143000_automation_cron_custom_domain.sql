-- Reaponta o cron de automações para o domínio próprio (crm.easyfunnel.com.br), que passou a
-- servir a aplicação em 2026-09-10. O domínio `crm-easyfunnel.vercel.app` continua respondendo,
-- então esta troca não é urgente do ponto de vista funcional — ela existe para o cron não depender
-- de um alias que um dia pode ser removido.
--
-- Mesmo `jobname` de 20260907050000: `cron.schedule` ATUALIZA o job existente em vez de duplicá-lo.
-- O secret continua vindo do Vault; nada de segredo literal aqui.
do $$
begin
  if exists (select 1 from vault.decrypted_secrets where name = 'automation_tick_secret') then
    perform cron.schedule(
      'automation-tick',
      '* * * * *',
      $job$
      select net.http_post(
        url := 'https://crm.easyfunnel.com.br/api/automations/tick',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-automation-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'automation_tick_secret')
        )
      );
      $job$
    );
  else
    -- Ambiente sem secret (dev local): não deixa o job agendado apontando pra produção.
    begin
      perform cron.unschedule('automation-tick');
    exception when others then
      null;
    end;
  end if;
end $$;
