-- Deshace 20261228100000_icu_estado_de_la_traida.sql. Se pierde el último
-- resultado por atleta (se vuelve a llenar en la siguiente importación); las
-- actividades no se tocan. La app vuelve a avisar solo de quien no ha dado su
-- permiso. El arreglo de `icu_traida_turno` NO se deshace: la versión de antes
-- falla siempre al soltar el turno.
begin;
drop function if exists public.icu_estado_de_mis_atletas();
drop function if exists public.icu_traida_conocidas(text, uuid, text[]);
drop function if exists public.icu_traida_estado_guardar(text, uuid, text);
drop table if exists private.icu_traida_estado;
commit;
