-- Achado 1 da revisão final da Fase 5: sync_conversation_on_message atualizava
-- last_message_preview incondicionalmente a cada insert, mesmo quando a mensagem
-- recém-inserida não é a mais recente por sent_at (ex.: logInboundMessageWithClient
-- registrando uma mensagem recebida com data no passado numa conversa ativa). O
-- last_message_at já era protegido com greatest(...); agora o preview só é
-- sobrescrito quando a nova mensagem é, de fato, >= o last_message_at atual.
create or replace function public.sync_conversation_on_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update conversations set
    last_message_preview = case
      when last_message_at is null or new.sent_at >= last_message_at
      then left(new.body, 140) else last_message_preview end,
    last_message_at = greatest(coalesce(last_message_at, new.sent_at), new.sent_at),
    unread_count = case when new.direction = 'inbound' then unread_count + 1 else unread_count end,
    updated_at = now()
  where id = new.conversation_id;
  return new;
end $$;
