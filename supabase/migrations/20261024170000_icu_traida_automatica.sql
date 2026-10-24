-- =============================================================================
-- LA TRAÍDA AUTOMÁTICA DE intervals.icu (24-oct-2026): el cron de Vercel y el
-- webhook de intervals.icu guardan lo que el atleta entrena SIN sesión de
-- usuario. ADITIVA: solo crea funciones; no toca tablas ni datos.
--
-- Por qué RPC con secreto y no una clave de servicio: la app no usa
-- `service_role` en runtime, a propósito (lib/supabase/no-service-role-in-runtime.test.ts).
-- Lo que necesita saltarse la RLS va en SECURITY DEFINER validando un secreto,
-- el mismo patrón que tenía el webhook de Strava: `private.webhook_secrets`
-- guarda el sha256 y `private.assert_webhook_secret` lo comprueba.
--
-- DESPUÉS DE APLICARLA, el dueño registra el secreto (el MISMO valor que la
-- variable `ICU_TRAIDA_DB_SECRET` de Vercel en la app del entrenador):
--
--   insert into private.webhook_secrets (name, secret_sha256)
--   values ('icu_traida', extensions.digest('<el secreto>', 'sha256'))
--   on conflict (name) do update set secret_sha256 = excluded.secret_sha256, updated_at = now();
--
-- Lo llaman `lib/intervals/traida-automatica.ts` (cron
-- `app/api/cron/intervals/route.ts` y webhook `app/api/intervals/webhook/route.ts`).
-- =============================================================================

-- Los atletas emparejados con intervals.icu (id de su ficha).
create or replace function public.icu_traida_atletas(p_secret text)
returns table (athlete_id uuid, icu_athlete_id text)
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  return query
    select a.id, trim(a.intervals_icu_athlete_id)
      from public.athletes a
     where coalesce(trim(a.intervals_icu_athlete_id), '') <> '';
end;
$function$;

-- El atleta nuestro de un id de intervals.icu (el webhook trae el suyo).
create or replace function public.icu_traida_resolver(p_secret text, p_icu_athlete_id text)
returns uuid
language plpgsql
stable security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_athlete uuid;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  select a.id into v_athlete
    from public.athletes a
   where trim(a.intervals_icu_athlete_id) = trim(p_icu_athlete_id)
   limit 1;
  return v_athlete;
end;
$function$;

-- Un turno para que dos pasadas del cron no se pisen: lo da si no hay otro
-- vigente (`p_segundos` de vida) y lo devuelve con `p_soltar`.
create table if not exists private.icu_traida_turno (
  id         boolean primary key default true check (id),
  hasta      timestamptz not null,
  tomado_en  timestamptz not null default now()
);

create or replace function public.icu_traida_turno(p_secret text, p_segundos integer, p_soltar boolean default false)
returns boolean
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_ok boolean;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if p_soltar then
    delete from private.icu_traida_turno;
    return true;
  end if;
  insert into private.icu_traida_turno (id, hasta, tomado_en)
  values (true, now() + make_interval(secs => greatest(p_segundos, 1)), now())
  on conflict (id) do update
     set hasta = excluded.hasta, tomado_en = excluded.tomado_en
   where private.icu_traida_turno.hasta < now()
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$function$;

-- Guarda (o actualiza) lo traído de UN atleta. Idempotente: `on conflict (id)`.
-- Nunca pisa lo que escriben otros (`matched_assignment_id`, `manual_pair`,
-- `tss`, `if_factor`) ni mueve una fila de un atleta a otro. `p_filas` son las
-- filas de `intervals_activities` en JSON; `p_zonas`, las de
-- `intervals_activity_details` (solo zonas). Devuelve cuántas filas guardó.
create or replace function public.icu_traida_guardar(
  p_secret text,
  p_athlete_id uuid,
  p_filas jsonb,
  p_zonas jsonb default '[]'::jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_n integer;
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if not exists (
    select 1 from public.athletes a
     where a.id = p_athlete_id and coalesce(trim(a.intervals_icu_athlete_id), '') <> ''
  ) then
    raise exception 'icu_traida_guardar: atleta sin intervals.icu' using errcode = '22023';
  end if;

  with filas as (
    select r.*
      from jsonb_populate_recordset(null::public.intervals_activities, coalesce(p_filas, '[]'::jsonb)) r
     where r.id is not null and r.start_date_local is not null
  ), puestas as (
    insert into public.intervals_activities as ia (
      id, athlete_id, source, external_id, start_date, start_date_local, type, name,
      description, distance_m, moving_time_s, elapsed_time_s, total_elevation_gain,
      average_speed, average_heartrate, max_heartrate, average_watts,
      weighted_average_watts, average_cadence, calories, pool_length, trainer,
      device_name, training_load, intensity, fetched_at, max_speed, max_watts,
      kilojoules, has_heartrate, device_watts, commute, perceived_exertion, feel,
      trimp, decoupling, efficiency_factor, polarization_index, lap_count, timezone,
      sub_type, datos
    )
    select
      f.id, p_athlete_id, f.source, f.external_id, f.start_date, f.start_date_local, f.type, f.name,
      f.description, f.distance_m, f.moving_time_s, f.elapsed_time_s, f.total_elevation_gain,
      f.average_speed, f.average_heartrate, f.max_heartrate, f.average_watts,
      f.weighted_average_watts, f.average_cadence, f.calories, f.pool_length, f.trainer,
      f.device_name, f.training_load, f.intensity, now(), f.max_speed, f.max_watts,
      f.kilojoules, f.has_heartrate, f.device_watts, f.commute, f.perceived_exertion, f.feel,
      f.trimp, f.decoupling, f.efficiency_factor, f.polarization_index, f.lap_count, f.timezone,
      f.sub_type, f.datos
      from filas f
    on conflict (id) do update set
      source = excluded.source, external_id = excluded.external_id,
      start_date = excluded.start_date, start_date_local = excluded.start_date_local,
      type = excluded.type, name = excluded.name, description = excluded.description,
      distance_m = excluded.distance_m, moving_time_s = excluded.moving_time_s,
      elapsed_time_s = excluded.elapsed_time_s, total_elevation_gain = excluded.total_elevation_gain,
      average_speed = excluded.average_speed, average_heartrate = excluded.average_heartrate,
      max_heartrate = excluded.max_heartrate, average_watts = excluded.average_watts,
      weighted_average_watts = excluded.weighted_average_watts, average_cadence = excluded.average_cadence,
      calories = excluded.calories, pool_length = excluded.pool_length, trainer = excluded.trainer,
      device_name = excluded.device_name, training_load = excluded.training_load,
      intensity = excluded.intensity, fetched_at = now(), max_speed = excluded.max_speed,
      -- El pico de potencia sale de los streams (otra traída): no se borra con un null.
      max_watts = coalesce(excluded.max_watts, ia.max_watts),
      kilojoules = excluded.kilojoules, has_heartrate = excluded.has_heartrate,
      device_watts = excluded.device_watts, commute = excluded.commute,
      perceived_exertion = excluded.perceived_exertion, feel = excluded.feel,
      trimp = excluded.trimp, decoupling = excluded.decoupling,
      efficiency_factor = excluded.efficiency_factor, polarization_index = excluded.polarization_index,
      lap_count = excluded.lap_count, timezone = excluded.timezone, sub_type = excluded.sub_type,
      datos = excluded.datos
    where ia.athlete_id = p_athlete_id
    returning 1
  )
  select count(*) into v_n from puestas;

  insert into public.intervals_activity_details as d (activity_id, hr_zone_buckets, power_zone_buckets, pace_zone_times, updated_at)
  select z.activity_id, z.hr_zone_buckets, z.power_zone_buckets, z.pace_zone_times, now()
    from jsonb_populate_recordset(null::public.intervals_activity_details, coalesce(p_zonas, '[]'::jsonb)) z
    join public.intervals_activities ia on ia.id = z.activity_id and ia.athlete_id = p_athlete_id
  on conflict (activity_id) do update set
    hr_zone_buckets = excluded.hr_zone_buckets,
    power_zone_buckets = excluded.power_zone_buckets,
    pace_zone_times = excluded.pace_zone_times,
    updated_at = now();

  return v_n;
end;
$function$;

revoke all on function public.icu_traida_atletas(text) from public;
revoke all on function public.icu_traida_resolver(text, text) from public;
revoke all on function public.icu_traida_turno(text, integer, boolean) from public;
revoke all on function public.icu_traida_guardar(text, uuid, jsonb, jsonb) from public;
grant execute on function public.icu_traida_atletas(text) to anon, authenticated;
grant execute on function public.icu_traida_resolver(text, text) to anon, authenticated;
grant execute on function public.icu_traida_turno(text, integer, boolean) to anon, authenticated;
grant execute on function public.icu_traida_guardar(text, uuid, jsonb, jsonb) to anon, authenticated;
