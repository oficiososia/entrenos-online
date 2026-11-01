-- =============================================================================
-- LOS SITIOS DEL TIEMPO DEL ATLETA (1-nov-2026)
--
-- Nexo pasa de UNA localidad a hasta CINCO sitios guardados por atleta (su
-- pueblo, el puerto al que sube, los pueblos de una ruta), uno de ellos el
-- PRINCIPAL: el de «Hoy», la cabecera, «Próximos días», el calendario y la
-- mejor hora. docs/specs/prevision-tiempo-nexo/ENCARGO-5-sitios.md.
--
-- UN CONCEPTO, UN SITIO. Hasta hoy la localidad vivía en
-- `athletes.weather_place_name/weather_lat/weather_lon` (20261031130000) y se
-- escribía por `athlete_update_own_profile`. Esta migración, en UNA
-- transacción:
--   1. crea `athlete_weather_places` con sus reglas EN LA BASE:
--        · como mucho 5 por atleta (trigger, con un candado por atleta);
--        · como mucho un principal (índice único parcial) y, si hay alguno,
--          EXACTAMENTE uno (trigger de restricción diferido: cambiar de
--          principal es desmarcar y marcar en la misma transacción);
--        · coordenadas YA a 2 decimales (`numeric(4,2)`/`numeric(5,2)`) y sin
--          repetir sitio (mismo punto) en la misma cuenta;
--   2. RLS: el atleta lee y escribe SOLO los suyos (por `auth.uid()` → su
--      ficha); `anon`, nada;
--   3. las escrituras van por cuatro funciones SECURITY INVOKER (la RLS se
--      aplica dentro) que hacen cada cambio en una transacción:
--      `weather_place_add`, `weather_place_set_principal`,
--      `weather_place_remove` (si se quita el principal, asciende el siguiente)
--      y `weather_place_reorder`;
--   4. COPIA la localidad de cada atleta como su sitio principal;
--   5. RETIRA las columnas viejas, sus checks y sus parámetros de
--      `athlete_update_own_profile`. Cambiar la firma exige BORRAR la de 11
--      parámetros antes de crear la de 7: con las dos, la llamada de
--      «Disponibilidad» (que nombra los siete de siempre) sería ambigua y
--      fallaría (ya pasó con 20261031130000).
--
-- NO APLICADA. La pega el dueño en el editor de Supabase (el servidor rechaza
-- desde aquí las migraciones con `drop`).
--
-- ORDEN DE DESPLIEGUE: primero esta migración, después el despliegue de Nexo
-- que la usa. Entre medias, la app vieja lee las columnas que ya no están:
-- `select("*")` no las trae y Nexo enseña la invitación (sin tiempo, sin
-- romperse); «Disponibilidad» sigue funcionando (la función de 7 parámetros
-- conserva sus nombres). Si se despliega antes la app nueva, la tabla no existe
-- y la app la lee como «sin sitios» (la invitación) hasta que se aplique.
-- =============================================================================

begin;

-- ─────────────────────────────────────────────────────────────── 1. La tabla

create table public.athlete_weather_places (
  id           uuid primary key default gen_random_uuid(),
  athlete_id   uuid not null references public.athletes(id) on delete cascade,
  nombre       text not null check (char_length(btrim(nombre)) between 1 and 120),
  lat          numeric(4,2) not null check (lat between -90 and 90),
  lon          numeric(5,2) not null check (lon between -180 and 180),
  es_principal boolean not null default false,
  orden        smallint not null default 0,
  created_at   timestamptz not null default now(),
  constraint athlete_weather_places_sin_repetir unique (athlete_id, lat, lon)
);

comment on table public.athlete_weather_places is
  'Sitios del tiempo del atleta (Nexo): hasta 5, uno principal. Coordenadas a 2 decimales. '
  'Se escriben por weather_place_add/_set_principal/_remove/_reorder.';

-- Como mucho UN principal por atleta.
create unique index athlete_weather_places_un_principal
  on public.athlete_weather_places (athlete_id) where es_principal;

create index athlete_weather_places_por_atleta
  on public.athlete_weather_places (athlete_id, orden);

-- Como mucho CINCO por atleta. El candado por atleta evita que dos altas a la
-- vez pasen las dos del cuarto al sexto.
create or replace function public.athlete_weather_places_tope()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('athlete_weather_places:' || new.athlete_id::text));
  if (select count(*) from public.athlete_weather_places p where p.athlete_id = new.athlete_id) >= 5 then
    raise exception 'Como mucho 5 sitios guardados' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger athlete_weather_places_tope
  before insert on public.athlete_weather_places
  for each row execute function public.athlete_weather_places_tope();

-- Si el atleta tiene sitios, EXACTAMENTE uno es el principal. Diferido: se
-- comprueba al cerrar la transacción, para poder desmarcar el viejo y marcar
-- el nuevo dentro de `weather_place_set_principal`.
create or replace function public.athlete_weather_places_un_principal()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_atleta uuid := coalesce(new.athlete_id, old.athlete_id);
  v_total int;
  v_principales int;
begin
  select count(*), count(*) filter (where es_principal)
    into v_total, v_principales
    from public.athlete_weather_places
   where athlete_id = v_atleta;
  if v_total > 0 and v_principales <> 1 then
    raise exception 'Tiene que haber exactamente un sitio principal' using errcode = 'P0001';
  end if;
  return null;
end;
$$;

create constraint trigger athlete_weather_places_un_principal
  after insert or update or delete on public.athlete_weather_places
  deferrable initially deferred
  for each row execute function public.athlete_weather_places_un_principal();

-- ─────────────────────────────────────────────────────────────── 2. La RLS

alter table public.athlete_weather_places enable row level security;

create policy athlete_weather_places_propios
  on public.athlete_weather_places
  for all
  to authenticated
  using (athlete_id in (select a.id from public.athletes a where a.user_id = (select auth.uid())))
  with check (athlete_id in (select a.id from public.athletes a where a.user_id = (select auth.uid())));

revoke all on public.athlete_weather_places from anon;
grant select, insert, update, delete on public.athlete_weather_places to authenticated;

-- ───────────────────────────────────────────────────── 3. Las escrituras

-- La ficha de quien llama; sin ficha, 42501 (no un 204 mudo).
create or replace function public.weather_place_mi_atleta()
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  v uuid;
begin
  select a.id into v from public.athletes a where a.user_id = (select auth.uid());
  if v is null then
    raise exception 'No hay ninguna ficha de atleta vinculada a este usuario' using errcode = '42501';
  end if;
  return v;
end;
$$;

-- Guarda un sitio. El primero es el principal. Redondea a 2 decimales aquí
-- también: la columna no guarda más, pero así el «mismo sitio» se compara bien.
create or replace function public.weather_place_add(p_nombre text, p_lat numeric, p_lon numeric)
returns public.athlete_weather_places
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_atleta uuid := public.weather_place_mi_atleta();
  v_fila public.athlete_weather_places;
  v_hay boolean;
begin
  if p_lat is null or p_lon is null or p_lat < -90 or p_lat > 90 or p_lon < -180 or p_lon > 180 then
    raise exception 'Coordenadas fuera de rango' using errcode = '22023';
  end if;
  select exists (select 1 from public.athlete_weather_places where athlete_id = v_atleta) into v_hay;
  insert into public.athlete_weather_places (athlete_id, nombre, lat, lon, es_principal, orden)
  values (
    v_atleta,
    btrim(p_nombre),
    round(p_lat, 2),
    round(p_lon, 2),
    not v_hay,
    coalesce((select max(orden) + 1 from public.athlete_weather_places where athlete_id = v_atleta), 0)
  )
  returning * into v_fila;
  return v_fila;
end;
$$;

create or replace function public.weather_place_set_principal(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_atleta uuid := public.weather_place_mi_atleta();
begin
  if not exists (select 1 from public.athlete_weather_places where id = p_id and athlete_id = v_atleta) then
    raise exception 'Ese sitio no es tuyo' using errcode = '42501';
  end if;
  -- Dos pasos: el índice único parcial no se puede diferir.
  update public.athlete_weather_places set es_principal = false
   where athlete_id = v_atleta and es_principal and id <> p_id;
  update public.athlete_weather_places set es_principal = true
   where id = p_id and athlete_id = v_atleta;
end;
$$;

create or replace function public.weather_place_remove(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_atleta uuid := public.weather_place_mi_atleta();
  v_era_principal boolean;
begin
  delete from public.athlete_weather_places
   where id = p_id and athlete_id = v_atleta
  returning es_principal into v_era_principal;
  if not found then
    raise exception 'Ese sitio no es tuyo' using errcode = '42501';
  end if;
  -- Si era el principal, asciende el primero que quede.
  if v_era_principal then
    update public.athlete_weather_places set es_principal = true
     where id = (
       select id from public.athlete_weather_places
        where athlete_id = v_atleta
        order by orden, created_at
        limit 1
     );
  end if;
end;
$$;

-- El orden de la lista, tal cual llega (los ids que no son suyos se ignoran).
create or replace function public.weather_place_reorder(p_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_atleta uuid := public.weather_place_mi_atleta();
begin
  update public.athlete_weather_places p
     set orden = array_position(p_ids, p.id) - 1
   where p.athlete_id = v_atleta and p.id = any (p_ids);
end;
$$;

revoke all on function public.weather_place_mi_atleta() from public, anon;
revoke all on function public.weather_place_add(text, numeric, numeric) from public, anon;
revoke all on function public.weather_place_set_principal(uuid) from public, anon;
revoke all on function public.weather_place_remove(uuid) from public, anon;
revoke all on function public.weather_place_reorder(uuid[]) from public, anon;
grant execute on function public.weather_place_mi_atleta() to authenticated;
grant execute on function public.weather_place_add(text, numeric, numeric) to authenticated;
grant execute on function public.weather_place_set_principal(uuid) to authenticated;
grant execute on function public.weather_place_remove(uuid) to authenticated;
grant execute on function public.weather_place_reorder(uuid[]) to authenticated;
revoke all on function public.athlete_weather_places_tope() from public, anon;
revoke all on function public.athlete_weather_places_un_principal() from public, anon;

-- ─────────────────────────────── 4. La localidad de cada atleta, a su principal

insert into public.athlete_weather_places (athlete_id, nombre, lat, lon, es_principal, orden)
select a.id, a.weather_place_name, round(a.weather_lat, 2), round(a.weather_lon, 2), true, 0
  from public.athletes a
 where a.weather_place_name is not null
   and a.weather_lat is not null
   and a.weather_lon is not null;

-- ───────────── 5. Fuera las columnas viejas y sus parámetros de la función

drop function if exists public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric, text, numeric, numeric, boolean
);

alter table public.athletes
  drop constraint if exists athletes_weather_place_completa,
  drop constraint if exists athletes_weather_lat_rango,
  drop constraint if exists athletes_weather_lon_rango;

alter table public.athletes
  drop column if exists weather_place_name,
  drop column if exists weather_lat,
  drop column if exists weather_lon;

-- La de siempre (20260815073201), con sus siete columnas: la localidad ya no
-- es de la ficha.
create function public.athlete_update_own_profile(
  p_available_days        int[]   default null,
  p_weekly_hours_target   numeric default null,
  p_min_weekly_hours      numeric default null,
  p_max_weekly_hours      numeric default null,
  p_includes_gym          boolean default null,
  p_equipment_profile     jsonb   default null,
  p_body_weight_kg        numeric default null
)
returns public.athletes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fila public.athletes;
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

  update public.athletes a
     set available_days      = coalesce(p_available_days,      a.available_days),
         weekly_hours_target = coalesce(p_weekly_hours_target, a.weekly_hours_target),
         min_weekly_hours    = coalesce(p_min_weekly_hours,    a.min_weekly_hours),
         max_weekly_hours    = coalesce(p_max_weekly_hours,    a.max_weekly_hours),
         includes_gym        = coalesce(p_includes_gym,        a.includes_gym),
         equipment_profile   = coalesce(p_equipment_profile,   a.equipment_profile),
         body_weight_kg      = coalesce(p_body_weight_kg,      a.body_weight_kg)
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
  'Autoservicio del ATLETA sobre su ficha. Escribe exactamente siete columnas '
  '—horas objetivo/minimo/maximo, dias disponibles, gimnasio, material y peso— '
  'y solo en la fila de quien llama. La localidad del tiempo ya no es de la '
  'ficha: vive en athlete_weather_places (20261101140000). SECURITY DEFINER '
  'porque un grant por columna no puede separar al atleta del coach.';

revoke all on function public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric
) from public;
grant execute on function public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric
) to authenticated;
revoke execute on function public.athlete_update_own_profile(
  int[], numeric, numeric, numeric, boolean, jsonb, numeric
) from anon;

commit;
