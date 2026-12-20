-- Deshace 20261221110000_mover_bloques_transaccional.sql (21-dic-2026). NO APLICADA.
-- Quita las tres funciones; el esquema queda como estaba (la migración no toca
-- tablas ni constraints). La app vuelve sola al camino de hoy: sin la función
-- (PGRST202 / 42883) «Mover» y «Deshacer» escriben paso a paso por PostgREST.
begin;
drop function if exists public.restaurar_instantanea(uuid);
drop function if exists public.mover_bloques(uuid, date, integer, date, date, date, date, jsonb, uuid[], jsonb, jsonb, jsonb, jsonb);
drop function if exists public.fn_temporada_igual(jsonb, jsonb);
commit;
