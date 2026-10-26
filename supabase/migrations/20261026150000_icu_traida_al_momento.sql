-- =============================================================================
-- TRAER AL MOMENTO (26-oct-2026): la última hora a la que se le trajeron las
-- actividades de intervals.icu a cada atleta FUERA del cron, para no pedírselas
-- a su API cada vez que alguien abre una pantalla. ADITIVA: crea una tabla
-- privada y una función; no toca tablas ni datos que existan.
--
-- Por qué: Gonzalo corrió el 26-oct a las 10:44 y el entrenador vio su entreno
-- «Planificado» con «Hecho —» todo el día, porque la traída solo corría en el
-- cron diario de las 05:00 UTC. Ahora la app del entrenador trae en segundo
-- plano al abrir la ficha, el plan o la semana del grupo, y la del atleta al
-- abrir «Hoy» y al pulsar «Marcar hecho» (`lib/intervals/traer-al-momento.ts`).
-- Esta tabla es el límite: una vez cada 15 minutos por atleta (a mano, uno por
-- minuto), sea cual sea la pantalla o el aparato que lo pide.
--
-- Mismo patrón que `20261024170000_icu_traida_automatica.sql` (el turno del
-- cron vive al lado, en `private.icu_traida_turno`): SECURITY DEFINER validando
-- el secreto `icu_traida`. Solo el servidor de la app del entrenador lo tiene.
--
-- Sin esta migración la app funciona igual: el límite cae a la memoria de cada
-- instancia (`turnosEnMemoria`), que es peor pero no rompe nada.
-- =============================================================================

create table if not exists private.icu_traida_al_momento (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  traida_en  timestamptz not null
);

-- Toma el turno de UN atleta si su última traída es de hace más de
-- `p_segundos`, y apunta la de ahora. Atómico: dos pantallas abiertas a la vez
-- no traen dos veces. Devuelve si lo dio.
create or replace function public.icu_traida_al_momento(p_secret text, p_athlete_id uuid, p_segundos integer)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_ok boolean;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  insert into private.icu_traida_al_momento as t (athlete_id, traida_en)
  values (p_athlete_id, now())
  on conflict (athlete_id) do update
     set traida_en = excluded.traida_en
   where t.traida_en < now() - make_interval(secs => greatest(p_segundos, 1))
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$function$;

revoke all on function public.icu_traida_al_momento(text, uuid, integer) from public;
grant execute on function public.icu_traida_al_momento(text, uuid, integer) to anon, authenticated;
