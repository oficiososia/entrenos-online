-- Deshace 20261220150000_reloj_envio_continuo.sql (la cola del reloj, fase 9).
-- Lo preparado se pierde; lo ya mandado a intervals.icu se queda allí.
begin;
drop function if exists public.reloj_cron_enviados(text, uuid, text[], timestamptz);
drop function if exists public.reloj_cron_por_enviar(text, date, integer);
drop table if exists public.reloj_preparados;
commit;
