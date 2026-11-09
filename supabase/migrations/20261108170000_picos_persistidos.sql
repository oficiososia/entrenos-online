-- ============================================================================
-- 20261108170000 · Los picos del atleta, PRECALCULADOS y guardados
--
-- SIN APLICAR (la aplica el dueño, a mano en el SQL Editor; idempotente).
-- Una transacción: o entra todo o no entra nada. Se puede pegar sola (no
-- depende de la 8: redefine, idénticas, las dos funciones fn_mis_atletas_*).
--
-- POR QUÉ (9-nov): el proyecto está en el plan FREE con computación NANO y el
-- panel avisa «about to deplete its Disk IO Budget». La lectura de /analitica
-- (curvas de potencia de bici y de ritmo de carrera, potencia de carrera) lee
-- en CADA visita todo el histórico con sus streams: para el atleta con 131
-- salidas + 1.388 sesiones de TrainingPeaks son ~2.100 bloques de 8 kB (~17 MB,
-- ~920 ms de base en el plan nano). Con 10-30 atletas abriendo la pestaña, el
-- presupuesto de disco se acaba. Las curvas solo cambian cuando entra una
-- actividad nueva (o pasa el día: el «90 días» se mueve).
--
-- QUÉ HACE: una fila pequeña por atleta (`athlete_picos`: las curvas ya
-- calculadas, ~decenas de kB) con una CLAVE de invalidación barata (un hash de
-- nº de filas y marcas de fecha de sus actividades + el día + la versión del
-- cálculo, que pasa la app). La app lee la fila; si la clave coincide, pinta y
-- ya (sin tocar streams); si no, UN solo proceso la recalcula (reserva con
-- caducidad de 45 s, para que dos peticiones no recalculen a la vez) y la
-- guarda. Mientras otro recalcula, el resto sirve la fila anterior.
--
-- SEGURIDAD (mismos patrones que 8-rendimiento):
--  · RLS activada. SELECT: el atleta la suya y el entrenador la de sus atletas,
--    con `athlete_id = any ((select fn_mis_atletas_*())::uuid[])` (se evalúa
--    UNA vez por consulta; nada de funciones por fila).
--  · NADIE escribe por la tabla (sin GRANT de INSERT/UPDATE/DELETE ni policy):
--    se escribe solo por tres funciones SECURITY DEFINER que comprueban que el
--    atleta es el del usuario, validan que el payload es un objeto jsonb de
--    <= 256 kB y no hacen nada más.
--  · El payload NO lleva nada sensible de más: curvas (duración -> vatios,
--    distancia -> segundos), recuentos y el id/fecha de la actividad donde se
--    logró cada marca. Sin nombres, descripciones, ubicaciones ni pulso.
--  · Si el atleta se borra (RGPD), su fila se borra en cascada.
--
-- ADEMÁS (sección 7): `activity_sparklines`, las miniaturas del feed de Actividades,
-- que leían 30 streams completos en cada visita (~690 bloques, ~490 ms).
--
-- TOLERANCIA: la app funciona SIN esta migración (si la función no existe,
-- calcula como antes). Aplicarla es lo que quita la carga de disco.
--
-- COMPROBAR después (como atleta; sustituye los uuid):
--   begin; set local role authenticated;
--   select set_config('request.jwt.claims','{"sub":"<user_id>","role":"authenticated"}',true);
--   select public.fn_picos_estado('<athlete_id>', 'v1|2026-11-09');  -- jsonb con clave
--   rollback;
-- REVERTIR: ver el final del fichero.
-- ============================================================================

begin;

-- 1. Los ids de atleta del usuario, UNA vez por consulta (idénticas a 8-rendimiento).
create or replace function public.fn_mis_atletas_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
    from athletes a
   where a.user_id = (select auth.uid());
$$;

create or replace function public.fn_mis_atletas_gestionados_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(a.id), '{}'::uuid[])
    from athletes a
   where a.coach_id = (select auth.uid());
$$;

revoke all on function public.fn_mis_atletas_ids() from public, anon;
revoke all on function public.fn_mis_atletas_gestionados_ids() from public, anon;
grant execute on function public.fn_mis_atletas_ids() to authenticated, service_role;
grant execute on function public.fn_mis_atletas_gestionados_ids() to authenticated, service_role;

-- 2. La tabla: una fila por atleta.
create table if not exists public.athlete_picos (
  athlete_id       uuid primary key references public.athletes(id) on delete cascade,
  -- Hash de lo que se calculó (ver fn_picos_clave). Null = aún no hay cálculo.
  clave            text,
  -- Las curvas ya calculadas (objeto jsonb pequeño; sin datos personales).
  payload          jsonb,
  calculado_en     timestamptz,
  -- Reserva del recálculo: si es reciente, alguien está calculando.
  calculando_desde timestamptz,
  constraint athlete_picos_payload_objeto check (payload is null or jsonb_typeof(payload) = 'object')
);

alter table public.athlete_picos enable row level security;

revoke all on table public.athlete_picos from public, anon, authenticated;
grant select on table public.athlete_picos to authenticated;
grant all on table public.athlete_picos to service_role;

drop policy if exists athlete_picos_athlete_select on public.athlete_picos;
create policy athlete_picos_athlete_select on public.athlete_picos
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));

drop policy if exists athlete_picos_coach_select on public.athlete_picos;
create policy athlete_picos_coach_select on public.athlete_picos
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

-- 3. La clave de invalidación: BARATA (solo índices y filas pequeñas; nunca los
--    streams). Cambia cuando entra, sale o se re-sincroniza una actividad, cuando
--    llega o cambia un detalle (streams) o la MMP de un fichero, cuando pasa el
--    día o cuando la app cambia la versión del cálculo (`p_extra`).
--    Medida con EXPLAIN (ANALYZE, BUFFERS) en el atleta más pesado (131 salidas,
--    1.388 sesiones TP): ~220 bloques, frente a ~2.100 y ~920 ms.
--    NO se concede a `authenticated`: la llama fn_picos_estado (que ya comprueba el acceso).
create or replace function public.fn_picos_clave(p_athlete_id uuid, p_extra text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select md5(concat_ws('|',
    left(coalesce(p_extra, ''), 64),
    -- intervals.icu: nº de actividades y la última lectura (re-sincronizar la mueve).
    (select count(*) || ':' || coalesce(max(ia.fetched_at)::text, '')
       from intervals_activities ia where ia.athlete_id = p_athlete_id),
    -- Detalle (streams): nº y última escritura. No se lee el jsonb.
    (select count(*) || ':' || coalesce(max(d.updated_at)::text, '')
       from intervals_activity_details d
      where d.activity_id in (select ia.id from intervals_activities ia where ia.athlete_id = p_athlete_id)),
    -- TrainingPeaks: nº y última fecha (solo el índice athlete_id, start_date_local, id).
    (select count(*) || ':' || coalesce(max(t.start_date_local)::text, '')
       from trainingpeaks_activities t where t.athlete_id = p_athlete_id),
    -- MMP / ritmo de los ficheros .FIT: nº de filas.
    (select count(*)
       from trainingpeaks_mmp m
      where m.actividad_id in (select t.id from trainingpeaks_activities t where t.athlete_id = p_athlete_id))
  ));
$$;

revoke all on function public.fn_picos_clave(uuid, text) from public, anon, authenticated;
grant execute on function public.fn_picos_clave(uuid, text) to service_role;

-- 4. Estado: la clave de AHORA, la de lo guardado, lo guardado y si alguien calcula.
--    Lo puede pedir el atleta (el suyo) o su entrenador (los suyos).
create or replace function public.fn_picos_estado(p_athlete_id uuid, p_extra text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_fila public.athlete_picos;
begin
  if not (p_athlete_id = any (public.fn_mis_atletas_ids() || public.fn_mis_atletas_gestionados_ids())) then
    return null;
  end if;
  select * into v_fila from public.athlete_picos where athlete_id = p_athlete_id;
  return jsonb_build_object(
    'clave', public.fn_picos_clave(p_athlete_id, p_extra),
    'guardada', v_fila.clave,
    'payload', v_fila.payload,
    'calculando', coalesce(v_fila.calculando_desde > now() - interval '45 seconds', false)
  );
end;
$$;

-- 5. Reservar el recálculo: true = lo haces tú; false = ya lo hace otro (hace < 45 s).
--    Atómico (INSERT ... ON CONFLICT DO UPDATE ... WHERE): dos peticiones a la vez, una gana.
--    Solo el atleta sobre lo suyo.
create or replace function public.fn_picos_reservar(p_athlete_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ok boolean;
begin
  if not (p_athlete_id = any (public.fn_mis_atletas_ids())) then
    return false;
  end if;
  insert into public.athlete_picos as p (athlete_id, calculando_desde)
  values (p_athlete_id, now())
  on conflict (athlete_id) do update
    set calculando_desde = now()
    where p.calculando_desde is null or p.calculando_desde < now() - interval '45 seconds'
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;

-- 6. Guardar lo calculado (y soltar la reserva). Solo el atleta sobre lo suyo;
--    el payload ha de ser un objeto jsonb de <= 256 kB. Con `p_payload` null
--    solo suelta la reserva (el cálculo falló).
create or replace function public.fn_picos_guardar(p_athlete_id uuid, p_clave text, p_payload jsonb)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not (p_athlete_id = any (public.fn_mis_atletas_ids())) then
    return false;
  end if;
  if p_payload is null then
    update public.athlete_picos set calculando_desde = null where athlete_id = p_athlete_id;
    return true;
  end if;
  if jsonb_typeof(p_payload) <> 'object' or pg_column_size(p_payload) > 262144 or p_clave is null or length(p_clave) > 64 then
    update public.athlete_picos set calculando_desde = null where athlete_id = p_athlete_id;
    return false;
  end if;
  insert into public.athlete_picos as p (athlete_id, clave, payload, calculado_en, calculando_desde)
  values (p_athlete_id, p_clave, p_payload, now(), null)
  on conflict (athlete_id) do update
    set clave = excluded.clave, payload = excluded.payload,
        calculado_en = excluded.calculado_en, calculando_desde = null;
  return true;
end;
$$;

revoke all on function public.fn_picos_estado(uuid, text) from public, anon;
revoke all on function public.fn_picos_reservar(uuid) from public, anon;
revoke all on function public.fn_picos_guardar(uuid, text, jsonb) from public, anon;
grant execute on function public.fn_picos_estado(uuid, text) to authenticated, service_role;
grant execute on function public.fn_picos_reservar(uuid) to authenticated, service_role;
grant execute on function public.fn_picos_guardar(uuid, text, jsonb) to authenticated, service_role;

-- 7. Las MINIATURAS (sparklines) del feed de Actividades. El feed de Nexo pide los
--    streams COMPLETOS de las 30 últimas actividades solo para dibujar una línea de
--    24 puntos por tarjeta: ~690 bloques y ~490 ms EN CADA visita al feed (la
--    pantalla más abierta). Se guarda la línea ya reducida (24 números) por
--    actividad; la app lee esa tabla y solo toca los streams de las actividades
--    nuevas (una vez cada una). Mismo patrón: RLS de lectura (atleta / entrenador),
--    escritura solo por función que comprueba que la actividad es del atleta.
create table if not exists public.activity_sparklines (
  activity_id  text primary key references public.intervals_activities(id) on delete cascade,
  athlete_id   uuid not null references public.athletes(id) on delete cascade,
  metric       text not null check (metric in ('heartrate', 'watts', 'velocity_smooth')),
  points       jsonb not null check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) between 2 and 64),
  calculado_en timestamptz not null default now()
);
create index if not exists activity_sparklines_athlete_idx on public.activity_sparklines (athlete_id);

alter table public.activity_sparklines enable row level security;
revoke all on table public.activity_sparklines from public, anon, authenticated;
grant select on table public.activity_sparklines to authenticated;
grant all on table public.activity_sparklines to service_role;

drop policy if exists activity_sparklines_athlete_select on public.activity_sparklines;
create policy activity_sparklines_athlete_select on public.activity_sparklines
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[]));

drop policy if exists activity_sparklines_coach_select on public.activity_sparklines;
create policy activity_sparklines_coach_select on public.activity_sparklines
  for select to authenticated
  using (athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[]));

-- Guarda hasta 60 miniaturas [{activity_id, metric, points}] de actividades DEL atleta
-- (las que no sean suyas o vengan mal formadas se ignoran). Devuelve cuántas guardó.
create or replace function public.fn_sparklines_guardar(p_athlete_id uuid, p_items jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_n integer := 0;
begin
  if not (p_athlete_id = any (public.fn_mis_atletas_ids())) then
    return 0;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then
    return 0;
  end if;
  insert into public.activity_sparklines as s (activity_id, athlete_id, metric, points, calculado_en)
  select x.activity_id, p_athlete_id, x.metric, x.points, now()
    from jsonb_to_recordset(p_items) as x(activity_id text, metric text, points jsonb)
    join public.intervals_activities ia on ia.id = x.activity_id and ia.athlete_id = p_athlete_id
   where x.metric in ('heartrate', 'watts', 'velocity_smooth')
     and case when jsonb_typeof(x.points) = 'array' then jsonb_array_length(x.points) between 2 and 64 else false end
  on conflict (activity_id) do update
    set metric = excluded.metric, points = excluded.points, calculado_en = excluded.calculado_en;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.fn_sparklines_guardar(uuid, jsonb) from public, anon;
grant execute on function public.fn_sparklines_guardar(uuid, jsonb) to authenticated, service_role;

commit;

-- ----------------------------------------------------------------------------
-- REVERTIR (pegar entero si algo va mal; la app vuelve a calcular en cada visita):
-- ----------------------------------------------------------------------------
-- begin;
--   drop function if exists public.fn_sparklines_guardar(uuid, jsonb);
--   drop table if exists public.activity_sparklines;
--   drop function if exists public.fn_picos_guardar(uuid, text, jsonb);
--   drop function if exists public.fn_picos_reservar(uuid);
--   drop function if exists public.fn_picos_estado(uuid, text);
--   drop function if exists public.fn_picos_clave(uuid, text);
--   drop table if exists public.athlete_picos;
--   (fn_mis_atletas_ids / fn_mis_atletas_gestionados_ids se quedan: las usa la 8)
-- commit;
