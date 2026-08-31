-- supabase/migrations/20260831130000_task_activity_event_types.sql
--
-- Isolado numa migration própria, sem usar os novos valores em nenhum outro comando aqui: o
-- Postgres rejeita ("unsafe use of new value of enum type") usar um valor de enum na mesma
-- transação em que ele foi adicionado. As migrations seguintes (Tasks 6-7), que de fato usam esses
-- valores em triggers/RPC, são arquivos separados aplicados depois desta já estar comitada.
alter type activity_event_type add value 'task_created';
alter type activity_event_type add value 'task_completed';
alter type activity_event_type add value 'activity_logged';
