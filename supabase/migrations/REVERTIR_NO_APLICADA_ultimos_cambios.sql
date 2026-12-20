-- Deshace 20261220120000_ultimos_cambios.sql (20-dic-2026). NO APLICADA.
-- Quita la tabla del historial; lo apuntado se pierde (los cambios en sí, no).

begin;

drop table if exists public.ultimos_cambios;

commit;
