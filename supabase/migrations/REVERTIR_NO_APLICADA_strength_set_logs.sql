-- Deshace 20261220210000_strength_set_logs.sql (20-dic-2026).
-- Borra las series apuntadas por los atletas: exporta la tabla antes si ya tiene filas.

begin;

drop table if exists public.strength_set_logs;
drop function if exists public.fn_strength_set_log_coherente();

commit;
