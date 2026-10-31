-- =============================================================================
-- LA LOCALIDAD DEL TIEMPO DEL ATLETA (31-oct-2026)
--
-- Nexo enseña el tiempo de las sesiones al aire libre de hoy y de los días
-- que vienen (docs/specs/prevision-tiempo-nexo/ENCARGO.md). Decisión del
-- entrenador: una localidad GUARDADA es la de por defecto, y el GPS del móvil
-- la sustituye en el momento si el atleta lo pide. Esta migración guarda esa
-- localidad: UNA sola fuente, en la ficha.
--
--   · `weather_place_name` — el nombre que ve el atleta («Alcobendas»).
--   · `weather_lat`, `weather_lon` — YA redondeadas a 2 decimales (~1 km, por
--     debajo de la rejilla de ~7 km del modelo: más precisión solo regala su
--     posición; ver `redondearCoordenada` en lib/meteo/open-meteo.ts). El
--     `numeric(4,2)`/`numeric(5,2)` lo hace cumplir el tipo, no la buena fe.
--   · Las tres van juntas o ninguna (check).
--
-- La escritura va por `athlete_update_own_profile`, la ÚNICA vía por la que el
-- atleta escribe en `athletes` (20260815073201: un grant por columna no separa
-- al atleta del entrenador porque comparten `authenticated`). NO se añade una
-- policy de UPDATE.
--
-- La función cambia de firma (diez parámetros en vez de siete). Un `create or
-- replace` con parámetros nuevos NO sustituye a la vieja: crea una SOBRECARGA,
-- y como todos los parámetros tienen valor por defecto, la llamada de
-- «Disponibilidad» (que nombra solo los siete de siempre) casaría con las dos
-- y fallaría por ambigua. Por eso se borra la de siete y se crea la de diez,
-- en la misma transacción. «Disponibilidad» sigue funcionando sin tocarla:
-- los tres parámetros nuevos llevan `default null`.
--
-- Borrar: mandar los campos a null no borra (la función usa `coalesce`, como
-- siempre). Para quitar la localidad está `p_weather_clear`.
--
-- NO APLICADA. La aplica el dueño o se aplica con su permiso explícito.
-- =============================================================================

alter table public.athletes
  add column if not exists weather_place_name text,
  add column if not exists weather_lat numeric(4,2),
  add column if not exists weather_lon numeric(5,2);

alter table public.athletes
  add constraint athletes_weather_place_completa check (
    (weather_place_name is null and weather_lat is null and weather_lon is null)
    or (weather_place_name is not null and weather_lat is not null and weather_lon is not null)
  ),
  add constraint athletes_weather_lat_rango check (weather_lat is null or weather_lat between -90 and 90),
  add constraint athletes_weather_lon_rango check (weather_lon is null or weather_lon between -180 and 180);

comment on column public.athletes.weather_place_name is
  'Localidad del tiempo (Nexo): el nombre que ve el atleta. Va con weather_lat/weather_lon o ninguna.';
comment on column public.athletes.weather_lat is
  'Latitud de la localidad del tiempo, redondeada a 2 decimales (~1 km).';
comment on column public.athletes.weather_lon is
  'Longitud de la localidad del tiempo, redondeada a 2 decimales (~1 km).';

drop function if exists public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric
);

create function public.athlete_update_own_profile(
  p_available_days        int[]   default null,
  p_weekly_hours_target   numeric default null,
  p_min_weekly_hours      numeric default null,
  p_max_weekly_hours      numeric default null,
  p_includes_gym          boolean default null,
  p_equipment_profile     jsonb   default null,
  p_body_weight_kg        numeric default null,
  p_weather_place_name    text    default null,
  p_weather_lat           numeric default null,
  p_weather_lon           numeric default null,
  p_weather_clear         boolean default false
)
returns public.athletes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fila public.athletes;
  v_nombre text := nullif(btrim(p_weather_place_name), '');
begin
  if p_weekly_hours_target is not null
     and (p_weekly_hours_target < 0 or p_weekly_hours_target > 40) then
    raise exception 'Las horas semanales objetivo deben estar entre 0 y 40';
  end if;

  if p_min_weekly_hours is not null
     and (p_min_weekly_hours < 0 or p_min_weekly_hours > 40) then
    raise exception 'El minimo de horas debe estar entre 0 y 40';
  end if;

  if p_max_weekly_hours is not null
     and (p_max_weekly_hours < 0 or p_max_weekly_hours > 40) then
    raise exception 'El maximo de horas debe estar entre 0 y 40';
  end if;

  if p_min_weekly_hours is not null and p_max_weekly_hours is not null
     and p_min_weekly_hours > p_max_weekly_hours then
    raise exception 'El minimo de horas no puede superar al maximo';
  end if;

  if p_available_days is not null then
    if array_length(p_available_days, 1) is null then
      raise exception 'Hay que dejar al menos un dia disponible';
    end if;
    if exists (select 1 from unnest(p_available_days) d where d < 1 or d > 7) then
      raise exception 'Los dias disponibles van de 1 (lunes) a 7 (domingo)';
    end if;
  end if;

  if p_body_weight_kg is not null
     and (p_body_weight_kg < 25 or p_body_weight_kg > 250) then
    raise exception 'El peso debe estar entre 25 y 250 kg';
  end if;

  -- La localidad del tiempo: las tres juntas o ninguna, y en rango.
  if (v_nombre is null) <> (p_weather_lat is null)
     or (v_nombre is null) <> (p_weather_lon is null) then
    raise exception 'La localidad necesita nombre, latitud y longitud';
  end if;
  if p_weather_lat is not null and (p_weather_lat < -90 or p_weather_lat > 90) then
    raise exception 'La latitud debe estar entre -90 y 90';
  end if;
  if p_weather_lon is not null and (p_weather_lon < -180 or p_weather_lon > 180) then
    raise exception 'La longitud debe estar entre -180 y 180';
  end if;
  if v_nombre is not null and char_length(v_nombre) > 120 then
    raise exception 'El nombre de la localidad es demasiado largo';
  end if;
  if coalesce(p_weather_clear, false) and v_nombre is not null then
    raise exception 'O se guarda una localidad o se quita, no las dos cosas';
  end if;

  update public.athletes a
     set available_days      = coalesce(p_available_days,      a.available_days),
         weekly_hours_target = coalesce(p_weekly_hours_target, a.weekly_hours_target),
         min_weekly_hours    = coalesce(p_min_weekly_hours,    a.min_weekly_hours),
         max_weekly_hours    = coalesce(p_max_weekly_hours,    a.max_weekly_hours),
         includes_gym        = coalesce(p_includes_gym,        a.includes_gym),
         equipment_profile   = coalesce(p_equipment_profile,   a.equipment_profile),
         body_weight_kg      = coalesce(p_body_weight_kg,      a.body_weight_kg),
         -- Redondeo en la base también: la columna no guarda más de 2
         -- decimales aunque el cliente mande más.
         weather_place_name  = case when coalesce(p_weather_clear, false) then null
                                    else coalesce(v_nombre, a.weather_place_name) end,
         weather_lat         = case when coalesce(p_weather_clear, false) then null
                                    else coalesce(round(p_weather_lat, 2), a.weather_lat) end,
         weather_lon         = case when coalesce(p_weather_clear, false) then null
                                    else coalesce(round(p_weather_lon, 2), a.weather_lon) end
   where a.user_id = (select auth.uid())
  returning a.* into v_fila;

  if not found then
    raise exception 'No hay ninguna ficha de atleta vinculada a este usuario'
      using errcode = '42501';
  end if;

  return v_fila;
end;
$$;

comment on function public.athlete_update_own_profile is
  'Autoservicio del ATLETA sobre su ficha. Escribe exactamente diez columnas '
  '—horas objetivo/minimo/maximo, dias disponibles, gimnasio, material, peso '
  'y la localidad del tiempo (nombre, lat, lon; o la quita con p_weather_clear)— '
  'y solo en la fila de quien llama. SECURITY DEFINER porque un grant por '
  'columna no puede separar al atleta del coach: comparten el rol '
  '`authenticated`. Levanta excepcion si no encuentra fila, para que un fallo '
  'de permisos no llegue al cliente como un 204 silencioso.';

revoke all on function public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric, text, numeric, numeric, boolean
) from public;
grant execute on function public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric, text, numeric, numeric, boolean
) to authenticated;
-- `anon` tiene concesión PROPIA sobre las funciones nuevas de `public`
-- (20260815073231): el revoke de `public` no se la quita.
revoke execute on function public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric, text, numeric, numeric, boolean
) from anon;
