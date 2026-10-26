-- =============================================================================
-- EL DETALLE EN LA TRAÍDA SIN SESIÓN (26-oct-2026): el cron y «traer al
-- momento» guardan también los STREAMS (y las vueltas) de las carreras y las
-- bicis que traen. ADITIVA: solo crea funciones; no toca tablas ni datos.
--
-- Por qué: de las 47 carreras de intervals.icu solo 12 tenían streams (las que
-- trajo el botón «Traer actividades», que los pide con sesión). Sin streams no
-- hay picos: la curva de ritmo de «Carga» (`lib/carga/picos-de-carrera.ts`) y
-- la de potencia los sacan de `intervals_activity_details.streams`, igual que
-- de lo que trae el botón. Así una carrera larga de hoy sube su 10 km y su
-- 21 km sin pulsar nada. No hay concepto nuevo: es el MISMO detalle, en la
-- MISMA tabla, que ya escribe `traerDetalleIcu` con sesión.
--
-- Mismo patrón que `20261024170000_icu_traida_automatica.sql`: SECURITY DEFINER
-- validando el secreto `icu_traida`. Sin esta migración la traída sigue igual
-- que antes (sin detalle): no gasta llamadas a su API.
--
-- Lo llama `lib/intervals/traida-automatica.ts` (`detalleSinSesion`).
-- =============================================================================

-- De esos ids del atleta, los que aún NO tienen streams (para no pedirlos dos veces).
create or replace function public.icu_traida_sin_streams(p_secret text, p_athlete_id uuid, p_ids text[])
returns setof text
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  return query
    select ia.id
      from public.intervals_activities ia
      left join public.intervals_activity_details d on d.activity_id = ia.id
     where ia.athlete_id = p_athlete_id
       and ia.id = any(coalesce(p_ids, '{}'::text[]))
       and d.streams is null;
end;
$function$;

-- Guarda el detalle (streams y vueltas) de UNA actividad del atleta, sin tocar
-- sus zonas; y su pico de potencia si lo trae. Devuelve si la guardó (false =
-- la actividad no es de ese atleta).
create or replace function public.icu_traida_detalle(
  p_secret text,
  p_athlete_id uuid,
  p_activity_id text,
  p_streams jsonb,
  p_laps jsonb,
  p_max_watts integer default null
)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if not exists (
    select 1 from public.intervals_activities ia where ia.id = p_activity_id and ia.athlete_id = p_athlete_id
  ) then
    return false;
  end if;

  insert into public.intervals_activity_details as d (activity_id, streams, laps, updated_at)
  values (p_activity_id, p_streams, p_laps, now())
  on conflict (activity_id) do update set
    streams = coalesce(excluded.streams, d.streams),
    laps = coalesce(excluded.laps, d.laps),
    updated_at = now();

  if p_max_watts is not null and p_max_watts > 0 then
    update public.intervals_activities set max_watts = p_max_watts where id = p_activity_id;
  end if;
  return true;
end;
$function$;

revoke all on function public.icu_traida_sin_streams(text, uuid, text[]) from public;
revoke all on function public.icu_traida_detalle(text, uuid, text, jsonb, jsonb, integer) from public;
grant execute on function public.icu_traida_sin_streams(text, uuid, text[]) to anon, authenticated;
grant execute on function public.icu_traida_detalle(text, uuid, text, jsonb, jsonb, integer) to anon, authenticated;
