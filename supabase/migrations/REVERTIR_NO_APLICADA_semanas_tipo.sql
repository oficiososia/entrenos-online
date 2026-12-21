-- Deshace 20261223100000_semanas_tipo.sql (23-dic-2026). NO APLICADA.
-- Quita la tabla única de la semana tipo. Las tablas de origen
-- (coach_week_pattern, periodization_day_preferences, mesocycle_week_sessions)
-- no se tocaron, así que no se pierde nada que no estuviera ya allí: solo lo
-- que se hubiera escrito DIRECTAMENTE en semanas_tipo después de aplicarla
-- (si el código ya escribía aquí, copiarlo antes a mano).

begin;

drop table if exists public.semanas_tipo;

commit;
