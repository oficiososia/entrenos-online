-- Deshace 20261222100000_icu_token_sin_sesion.sql.
begin;
drop function if exists public.icu_traida_token(text, uuid);
drop function if exists public.reloj_cron_token(text, uuid);
commit;
