-- Isola os dois ALTER TYPE numa migration própria, sem usar os novos valores em nenhum outro
-- comando aqui: o Postgres rejeita ("unsafe use of new value of enum type") usar um valor de enum
-- na mesma transação em que ele foi adicionado. As migrations seguintes (Tasks 3-7), que de fato
-- usam 'deal' e 'stage_changed' em triggers/tabelas, são arquivos separados aplicados depois desta
-- já estar comitada.
alter type custom_field_entity add value 'deal';
alter type activity_event_type add value 'stage_changed';
