-- Deshace 20261220170000_reloj_envio_continuo.sql (la cola del reloj, fase 9).
-- Lo preparado se pierde; lo ya mandado a intervals.icu se queda allí.
begin;
drop trigger if exists reloj_invalidar_por_asignacion on public.workout_assignments;
drop function if exists public.reloj_invalidar_por_asignacion();
drop function if exists public.reloj_cron_enviados(text, uuid, text[], timestamptz);
drop function if exists public.reloj_cron_por_enviar(text, date, integer);
drop table if exists public.reloj_preparados;
commit;
