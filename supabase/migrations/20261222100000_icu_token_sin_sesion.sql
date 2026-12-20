-- El token OAuth del atleta SIN sesión (revisión de intervals.icu, 20-dic-2026).
-- NO APLICADA. Va con la 20261220170000_reloj_envio_continuo.sql (usa su secreto
-- `reloj_cron`); la parte de la traída (`icu_traida`) vale sola.
--
-- Por qué. Las condiciones de la API de intervals.icu (en vigor el 31-dic-2026,
-- cláusula 3.1) piden OAuth a las apps de varios usuarios, no una clave personal
-- compartida. El cron de la traída, su webhook y el cron del reloj hablaban con
-- intervals.icu con la clave del entrenador (`INTERVALS_ICU_API_KEY`) porque sin
-- sesión no podían leer el token del atleta (`icu_get_token` exige ser su
-- entrenador o él). Además, su `upsert` por `external_id` solo reconoce eventos
-- creados por la MISMA app: lo que «Enviar ahora» mandó con el token, el cron
-- con la clave lo duplicaba. Con estas dos funciones, todo va con el token.
--
--   · `icu_traida_token`: el token del atleta para la traída (secreto `icu_traida`).
--   · `reloj_cron_token`: el mismo, para el cron del reloj (secreto `reloj_cron`).
--
-- Devuelven NULL si el atleta no dio permiso (enlace manual): entonces no se le
-- trae ni se le manda nada sin sesión. Nada de esto escribe.
--
-- Deshacer: REVERTIR_NO_APLICADA_icu_token_sin_sesion.sql.
-- Test: lib/intervals/token-sin-sesion-migracion.test.ts (PGlite).

begin;

create or replace function public.icu_traida_token(p_secret text, p_athlete_id uuid)
returns text
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_token text;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  select nullif(trim(c.access_token), '') into v_token
    from public.intervals_icu_connections c
   where c.athlete_id = p_athlete_id;
  return v_token;
end;
$function$;

create or replace function public.reloj_cron_token(p_secret text, p_athlete_id uuid)
returns text
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_token text;
begin
  perform private.assert_webhook_secret('reloj_cron', p_secret);
  select nullif(trim(c.access_token), '') into v_token
    from public.intervals_icu_connections c
   where c.athlete_id = p_athlete_id;
  return v_token;
end;
$function$;

revoke all on function public.icu_traida_token(text, uuid) from public;
revoke all on function public.reloj_cron_token(text, uuid) from public;
grant execute on function public.icu_traida_token(text, uuid) to anon, authenticated, service_role;
grant execute on function public.reloj_cron_token(text, uuid) to anon, authenticated, service_role;

commit;
