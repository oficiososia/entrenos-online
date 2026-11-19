-- =============================================================================
-- SEGMENTOS Y SUS PASOS (18-nov-2026, «Mis segmentos» de Nexo, paso 1).
-- Diseño: `docs/specs/mis-rutas/MIS-SEGMENTOS.md` (§2 el modelo, §9 lo construido).
--
-- QUÉ ES. Un SEGMENTO es un trozo fijo de terreno (una cuesta, una recta, la
-- vuelta a un circuito) y un PASO es cada vez que alguien lo recorre, con su
-- tiempo y sus medias. Es UN modelo para los dos dueños (decisión del dueño,
-- 18-nov): el atleta («Mis segmentos», lo que se construye ahora) o el
-- entrenador (los «tramos» de `docs/specs/tramos-propios/propuesta.md`, más
-- adelante, sobre estas MISMAS tablas). No hay segunda tabla.
--
-- OJO CON EL NOMBRE: `session_segments` (en inglés) son las PARTES de una
-- sesión planificada; `segmentos` (en español) es esto, el terreno.
--
-- QUÉ CREA
--   1. `public.segmentos`: el dueño (`athlete_id` O `coach_id`, exactamente
--      uno), la forma como la de `athlete_routes` (polilínea de Google,
--      precisión 5, y las alturas a la par), sus medidas, la tolerancia, la
--      caja y de dónde salió. Como mucho 100 por atleta y 300 por entrenador.
--   2. `public.segmento_pasos`: un paso por (segmento, actividad, índice). La
--      actividad es la de `actividad_trazas` (clave foránea: sin traza no hay
--      paso, y si la traza se va, sus pasos también).
--   3. Triggers: el tope, `updated_at`, la VERSIÓN (cambiar la forma, la
--      tolerancia o el deporte sube `version`, borra los pasos —ya no valen— y
--      vacía `buscado_at`) y la COHERENCIA de cada paso (la traza es de ese
--      atleta; el segmento es suyo o de su entrenador; la versión es la vigente).
--   4. `public.segmento_pasos_reemplazar`: la ÚNICA escritura de pasos con
--      sesión. Sustituye los de UN par segmento-actividad en una transacción;
--      si lo que hay ya es lo mismo, no escribe.
--   5. La traída SIN sesión (cron, webhook y «traer al momento» de la app del
--      entrenador; secreto `icu_traida`, el patrón de `icu_traida_traza`):
--      `icu_traida_segmentos` (los segmentos que le tocan a un atleta),
--      `icu_traida_trazas_recientes` (sus trazas guardadas hace poco) e
--      `icu_traida_pasos` (la misma escritura que 4).
--
-- RLS (patrón rápido de `20261108160000`: los ids del usuario en un array, UNA
-- vez por consulta):
--   · `segmentos`: el atleta ve y cambia los SUYOS; el entrenador ve y cambia
--     los suyos y VE (sin cambiar) los de sus atletas;
--   · `segmento_pasos`: el atleta, los suyos; el entrenador, los de sus atletas;
--   · `anon`, nada. Ninguna policy nombra grupos: nadie del grupo los ve.
--   El atleta TODAVÍA no ve los segmentos de su entrenador (será una policy más
--   de lectura cuando el entrenador pueda crearlos: decisión D2).
--
-- SOLO CREA: ni un borrado de objetos ni cambios en nada que exista (vale por
-- el MCP de Supabase). Se puede pegar dos veces.
--
-- NECESITA: `actividad_trazas` y las funciones `fn_mis_atletas_ids` y
-- `fn_mis_atletas_gestionados_ids` (20261118110000, ya aplicada),
-- `fn_is_coach_or_admin`, `private.assert_webhook_secret`, `athletes`,
-- `profiles` e `intervals_activities`.
--
-- ORDEN DE DESPLIEGUE: da igual. Sin las tablas, Nexo dice «Aún no se pueden
-- guardar segmentos» y no se rompe; las tablas sin Nexo no las usa nadie.
--
-- PRUEBA: `lib/segmentos/migracion-mis-segmentos.test.ts` la ejecuta de verdad
-- sobre Postgres en memoria (PGlite).
--
-- CÓMO REVERTIR (a mano, en el editor de SQL; aquí no se escribe la orden):
-- quitar las cuatro funciones de escritura y lectura (`segmento_pasos_reemplazar`,
-- `icu_traida_segmentos`, `icu_traida_trazas_recientes`, `icu_traida_pasos`),
-- la tabla `segmento_pasos`, la tabla `segmentos` y sus cuatro funciones de
-- trigger (`segmentos_tope`, `segmentos_actualizado`, `segmentos_version`,
-- `segmento_pasos_coherente`). Nada más las usa.
-- =============================================================================

begin;

-- ──────────────────────────────────────────────────────────── Los segmentos

create table if not exists public.segmentos (
  id            uuid primary key default gen_random_uuid(),
  -- EL DUEÑO: el atleta (Nexo, «Mis segmentos») o el entrenador. Exactamente uno.
  athlete_id    uuid references public.athletes(id) on delete cascade,
  coach_id      uuid references public.profiles(id) on delete cascade,
  nombre        text not null check (char_length(btrim(nombre)) between 1 and 80),
  deporte       text not null check (deporte in ('bici', 'carrera')),
  tipo          text not null default 'otro' check (tipo in ('subida', 'recta', 'otro')),
  -- La forma, como en athlete_routes: polilínea (precisión 5) y alturas a la par.
  puntos        text not null check (char_length(puntos) between 4 and 30000),
  alturas       smallint[] check (alturas is null or cardinality(alturas) between 2 and 1000),
  largo_m       integer not null check (largo_m between 200 and 100000),
  -- Desnivel positivo ACUMULADO.
  subida_m      integer not null default 0 check (subida_m between 0 and 10000),
  -- Pendiente NETA: lo que sube de principio a fin entre su largo.
  pendiente_pct numeric(4,1) not null default 0 check (pendiente_pct between -40 and 40),
  -- Lo que una traza puede apartarse de la línea (m).
  tolerancia_m  smallint not null default 25 check (tolerancia_m between 15 and 60),
  min_lat       double precision not null check (min_lat between -90 and 90),
  min_lon       double precision not null check (min_lon between -180 and 180),
  max_lat       double precision not null check (max_lat between -90 and 90),
  max_lon       double precision not null check (max_lon between -180 and 180),
  origen        text not null check (origen in ('actividad', 'ruta', 'subida_detectada', 'dibujado')),
  -- El id de la actividad o de la ruta de la que salió.
  origen_ref    text check (origen_ref is null or char_length(origen_ref) <= 64),
  -- Sube sola si cambia la forma, la tolerancia o el deporte (trigger).
  version       integer not null default 1 check (version >= 1),
  -- Fin de la última búsqueda completa en las salidas ya guardadas; null = a medias.
  buscado_at    timestamptz,
  archivado_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  constraint segmentos_un_dueno check (num_nonnulls(athlete_id, coach_id) = 1),
  constraint segmentos_caja_ordenada check (min_lat <= max_lat and min_lon <= max_lon)
);

comment on table public.segmentos is
  'Segmentos: trozos fijos de terreno (cuesta, recta, vuelta) del atleta («Mis segmentos», Nexo) o del entrenador. '
  'UN modelo para los dos dueños. Forma como athlete_routes (polilínea precisión 5 + alturas). '
  'No confundir con session_segments (partes de una sesión planificada). Nunca los ve el grupo.';

create index if not exists segmentos_del_atleta     on public.segmentos (athlete_id) where athlete_id is not null;
create index if not exists segmentos_del_entrenador on public.segmentos (coach_id)   where coach_id   is not null;

-- Como mucho 100 por atleta y 300 por entrenador. El candado por dueño evita
-- que dos altas a la vez pasen las dos del tope.
create or replace function public.segmentos_tope()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_dueno uuid := coalesce(new.athlete_id, new.coach_id);
  v_tope  integer := case when new.athlete_id is not null then 100 else 300 end;
begin
  perform pg_advisory_xact_lock(hashtext('segmentos:' || v_dueno::text));
  if (select count(*) from public.segmentos s
       where (new.athlete_id is not null and s.athlete_id = new.athlete_id)
          or (new.coach_id is not null and s.coach_id = new.coach_id)) >= v_tope then
    raise exception 'Como mucho % segmentos', v_tope using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace trigger segmentos_tope
  before insert on public.segmentos
  for each row execute function public.segmentos_tope();

-- `updated_at` al cambiar la fila.
create or replace function public.segmentos_actualizado()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger segmentos_actualizado
  before update on public.segmentos
  for each row execute function public.segmentos_actualizado();

-- ─────────────────────────────────────────────────────────────── Los pasos

create table if not exists public.segmento_pasos (
  id               uuid primary key default gen_random_uuid(),
  segmento_id      uuid not null references public.segmentos(id) on delete cascade,
  -- La versión del segmento con la que se midió (la vigente al guardar).
  segmento_version integer not null,
  athlete_id       uuid not null references public.athletes(id) on delete cascade,
  -- Sin traza no hay paso; si la traza se borra, sus pasos se van solos.
  actividad_id     text not null references public.actividad_trazas(actividad_id) on delete cascade,
  -- 1.º, 2.º… en la misma actividad (series en cuesta).
  indice           smallint not null check (indice between 1 and 50),
  inicio_at        timestamptz not null,
  -- Dentro de la actividad, interpolado en la puerta de inicio.
  t_inicio_s       real not null check (t_inicio_s >= 0),
  -- RELOJ DE PARED entre las dos puertas (con las paradas).
  duracion_s       real not null check (duracion_s > 0),
  pausa_s          real not null default 0 check (pausa_s >= 0),
  distancia_m      real not null check (distancia_m > 0),
  potencia_w       real,
  np_w             real,
  w_kg             real,
  fc_media         real,
  cadencia         real,
  velocidad_ms     real,
  vam_mh           real,
  -- `gps_dudoso`: casó con holgura; `con_pausa`: estuvo parado dentro. El mejor tiempo solo cuenta los `ok`.
  calidad          text not null default 'ok' check (calidad in ('ok', 'gps_dudoso', 'con_pausa')),
  detectado_at     timestamptz not null default now(),

  constraint segmento_pasos_unico unique (segmento_id, actividad_id, indice)
);

comment on table public.segmento_pasos is
  'Cada vez que un atleta recorre un segmento: tiempo entre puertas y medias (de la traza resumida de la actividad). '
  'Los escribe segmento_pasos_reemplazar (con sesión) o icu_traida_pasos (la traída sin sesión). '
  'Los ven el atleta y su entrenador; nunca el grupo.';

create index if not exists segmento_pasos_del_segmento    on public.segmento_pasos (segmento_id, inicio_at desc);
create index if not exists segmento_pasos_de_la_actividad on public.segmento_pasos (actividad_id);
create index if not exists segmento_pasos_del_atleta      on public.segmento_pasos (athlete_id);

-- LA VERSIÓN: si cambia la forma, la tolerancia o el deporte, los pasos
-- guardados ya no valen. Sube `version`, los borra y deja la búsqueda a medias.
-- DEFINER para que borre TODOS los pasos (los de cualquier atleta, en un
-- segmento de entrenador); solo se dispara por un cambio que la RLS ya dejó hacer.
create or replace function public.segmentos_version()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.puntos is distinct from old.puntos
     or new.tolerancia_m is distinct from old.tolerancia_m
     or new.deporte is distinct from old.deporte then
    new.version := old.version + 1;
    new.buscado_at := null;
    delete from public.segmento_pasos p where p.segmento_id = old.id;
  else
    new.version := old.version;
  end if;
  return new;
end;
$$;

create or replace trigger segmentos_version
  before update on public.segmentos
  for each row execute function public.segmentos_version();

-- LA COHERENCIA de un paso. DEFINER y solo lee: el atleta no ve el segmento de
-- su entrenador ni la ficha de otro, y aquí hay que mirarlos.
create or replace function public.segmento_pasos_coherente()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_atleta_seg uuid;
  v_coach_seg  uuid;
  v_version    integer;
begin
  if not exists (
    select 1 from public.actividad_trazas t
     where t.actividad_id = new.actividad_id and t.athlete_id = new.athlete_id
  ) then
    raise exception 'La actividad % no es de ese atleta', new.actividad_id using errcode = '23514';
  end if;

  select s.athlete_id, s.coach_id, s.version
    into v_atleta_seg, v_coach_seg, v_version
    from public.segmentos s
   where s.id = new.segmento_id;
  if not found then
    raise exception 'El segmento no existe' using errcode = '23503';
  end if;
  if not (
    v_atleta_seg is not distinct from new.athlete_id
    or (v_coach_seg is not null
        and v_coach_seg = (select a.coach_id from public.athletes a where a.id = new.athlete_id))
  ) then
    raise exception 'El segmento no es de ese atleta ni de su entrenador' using errcode = '23514';
  end if;
  if new.segmento_version is distinct from v_version then
    raise exception 'El segmento ha cambiado (versión %): hay que volver a medir', v_version using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace trigger segmento_pasos_coherente
  before insert or update on public.segmento_pasos
  for each row execute function public.segmento_pasos_coherente();

-- ───────────────────────────────────────────────────────────────── La RLS

alter table public.segmentos      enable row level security;
alter table public.segmento_pasos enable row level security;

do $$
declare
  v_mio       constant text := 'athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[])';
  v_de_los_mios constant text := 'athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])';
  -- El atleta escribe solo los que son SUYOS (nunca uno a nombre de un entrenador).
  v_atleta_escribe constant text := 'coach_id is null and athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[])';
  -- El entrenador escribe solo los SUYOS (nunca uno a nombre de un atleta).
  v_coach_escribe constant text :=
    'athlete_id is null and coach_id = (select auth.uid()) and (select public.fn_is_coach_or_admin())';
  -- …y VE los suyos y los de sus atletas.
  v_coach_ve constant text :=
    'coach_id = (select auth.uid()) or athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])';
  v_quien text;
  v_ve text;
  v_escribe text;
begin
  -- segmentos
  foreach v_quien in array array['athlete', 'coach'] loop
    v_ve := case v_quien when 'athlete' then v_mio else v_coach_ve end;
    v_escribe := case v_quien when 'athlete' then v_atleta_escribe else v_coach_escribe end;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmentos'
                    and policyname = format('segmentos_%s_select', v_quien)) then
      execute format('create policy segmentos_%s_select on public.segmentos for select to authenticated using (%s)', v_quien, v_ve);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmentos'
                    and policyname = format('segmentos_%s_insert', v_quien)) then
      execute format('create policy segmentos_%s_insert on public.segmentos for insert to authenticated with check (%s)', v_quien, v_escribe);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmentos'
                    and policyname = format('segmentos_%s_update', v_quien)) then
      execute format('create policy segmentos_%s_update on public.segmentos for update to authenticated using (%s) with check (%s)', v_quien, v_escribe, v_escribe);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmentos'
                    and policyname = format('segmentos_%s_delete', v_quien)) then
      execute format('create policy segmentos_%s_delete on public.segmentos for delete to authenticated using (%s)', v_quien, v_escribe);
    end if;
  end loop;

  -- segmento_pasos
  foreach v_quien in array array['athlete', 'coach'] loop
    v_ve := case v_quien when 'athlete' then v_mio else v_de_los_mios end;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmento_pasos'
                    and policyname = format('segmento_pasos_%s_select', v_quien)) then
      execute format('create policy segmento_pasos_%s_select on public.segmento_pasos for select to authenticated using (%s)', v_quien, v_ve);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmento_pasos'
                    and policyname = format('segmento_pasos_%s_insert', v_quien)) then
      execute format('create policy segmento_pasos_%s_insert on public.segmento_pasos for insert to authenticated with check (%s)', v_quien, v_ve);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmento_pasos'
                    and policyname = format('segmento_pasos_%s_update', v_quien)) then
      execute format('create policy segmento_pasos_%s_update on public.segmento_pasos for update to authenticated using (%s) with check (%s)', v_quien, v_ve, v_ve);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'segmento_pasos'
                    and policyname = format('segmento_pasos_%s_delete', v_quien)) then
      execute format('create policy segmento_pasos_%s_delete on public.segmento_pasos for delete to authenticated using (%s)', v_quien, v_ve);
    end if;
  end loop;
end;
$$;

revoke all on public.segmentos, public.segmento_pasos from anon, authenticated;
grant select, insert, update, delete on public.segmentos, public.segmento_pasos to authenticated;
grant all on public.segmentos, public.segmento_pasos to service_role;
revoke all on function public.segmentos_tope() from public, anon;
revoke all on function public.segmentos_actualizado() from public, anon;
revoke all on function public.segmentos_version() from public, anon;
revoke all on function public.segmento_pasos_coherente() from public, anon;

-- ─────────────────────────────────────────────── Escribir los pasos (con sesión)

-- Sustituye los pasos de UNA actividad por UN segmento. `p_pasos` es la lista
-- que arma `pasosParaGuardar` de `lib/segmentos/al-llegar.ts` (cada uno: indice, inicio_at,
-- t_inicio_s, duracion_s, pausa_s, distancia_m, potencia_w, np_w, w_kg,
-- fc_media, cadencia, velocidad_ms, vam_mh, calidad). Una lista vacía los borra.
-- INVOKER: la RLS decide qué segmento y qué traza se ven; el atleta y la
-- versión no llegan de fuera, se leen aquí. Devuelve cuántos quedan; -1 si el
-- segmento o la actividad no se ven. Si lo guardado ya es lo mismo, no escribe.
create or replace function public.segmento_pasos_reemplazar(
  p_segmento_id uuid,
  p_actividad_id text,
  p_pasos jsonb
)
returns integer
language plpgsql
set search_path to 'public', 'pg_catalog'
as $function$
declare
  v_athlete uuid;
  v_version integer;
  v_cuantos integer;
begin
  if p_pasos is null or jsonb_typeof(p_pasos) <> 'array' or jsonb_array_length(p_pasos) > 50 then
    raise exception 'p_pasos tiene que ser una lista de 50 pasos como mucho' using errcode = '22023';
  end if;
  select t.athlete_id into v_athlete from public.actividad_trazas t where t.actividad_id = p_actividad_id;
  if not found then
    return -1;
  end if;
  select s.version into v_version from public.segmentos s where s.id = p_segmento_id;
  if not found then
    return -1;
  end if;
  v_cuantos := jsonb_array_length(p_pasos);

  -- ¿Lo que hay es ya esto? Entonces no se toca (la red diaria repasa las mismas trazas dos días).
  if (select count(*) from public.segmento_pasos p
       where p.segmento_id = p_segmento_id and p.actividad_id = p_actividad_id) = v_cuantos
     and not exists (
       select 1
         from jsonb_array_elements(p_pasos) e
         left join public.segmento_pasos p
           on p.segmento_id = p_segmento_id
          and p.actividad_id = p_actividad_id
          and p.indice = (e ->> 'indice')::smallint
        where p.id is null
           or p.segmento_version <> v_version
           or abs(p.t_inicio_s - (e ->> 't_inicio_s')::real) > 0.2
           or abs(p.duracion_s - (e ->> 'duracion_s')::real) > 0.2
           or p.calidad is distinct from coalesce(e ->> 'calidad', 'ok')
     ) then
    return v_cuantos;
  end if;

  delete from public.segmento_pasos p
   where p.segmento_id = p_segmento_id and p.actividad_id = p_actividad_id;

  insert into public.segmento_pasos
    (segmento_id, segmento_version, athlete_id, actividad_id, indice, inicio_at, t_inicio_s, duracion_s, pausa_s,
     distancia_m, potencia_w, np_w, w_kg, fc_media, cadencia, velocidad_ms, vam_mh, calidad)
  select
    p_segmento_id, v_version, v_athlete, p_actividad_id,
    (e ->> 'indice')::smallint,
    (e ->> 'inicio_at')::timestamptz,
    (e ->> 't_inicio_s')::real,
    (e ->> 'duracion_s')::real,
    coalesce((e ->> 'pausa_s')::real, 0),
    (e ->> 'distancia_m')::real,
    (e ->> 'potencia_w')::real,
    (e ->> 'np_w')::real,
    (e ->> 'w_kg')::real,
    (e ->> 'fc_media')::real,
    (e ->> 'cadencia')::real,
    (e ->> 'velocidad_ms')::real,
    (e ->> 'vam_mh')::real,
    coalesce(e ->> 'calidad', 'ok')
  from jsonb_array_elements(p_pasos) e;
  return v_cuantos;
end;
$function$;

revoke all on function public.segmento_pasos_reemplazar(uuid, text, jsonb) from public, anon;
grant execute on function public.segmento_pasos_reemplazar(uuid, text, jsonb) to authenticated, service_role;

-- ─────────────────────────────────────────────── La traída sin sesión

-- Los segmentos que le tocan a un atleta: los SUYOS y los de SU entrenador,
-- sin los archivados. Cada uno, con su forma (sin las alturas, que el detector
-- no usa). Lista vacía si no tiene ninguno: quien llama no sigue.
create or replace function public.icu_traida_segmentos(
  p_secret text,
  p_athlete_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  return coalesce((
    select jsonb_agg(to_jsonb(s) - 'alturas' - 'origen' - 'origen_ref' - 'created_at' - 'updated_at' order by s.created_at)
      from public.segmentos s
     where s.archivado_at is null
       and (s.athlete_id = p_athlete_id
            or s.coach_id = (select a.coach_id from public.athletes a where a.id = p_athlete_id))
  ), '[]'::jsonb);
end;
$function$;

-- Las trazas de intervals.icu de un atleta guardadas o cambiadas desde
-- `p_desde`, con el deporte, el rodillo y el comienzo de su actividad (lo que
-- hace falta para medir). Las más recientes primero; como mucho 60.
create or replace function public.icu_traida_trazas_recientes(
  p_secret text,
  p_athlete_id uuid,
  p_desde timestamptz,
  p_limite integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  return coalesce((
    select jsonb_agg(x.fila)
      from (
        select jsonb_build_object(
                 'actividad_id', t.actividad_id,
                 'version', t.version,
                 'polilinea', t.polilinea,
                 'canales', t.canales,
                 'min_lat', t.min_lat, 'min_lon', t.min_lon, 'max_lat', t.max_lat, 'max_lon', t.max_lon,
                 'tipo', ia.type,
                 'rodillo', ia.trainer,
                 'inicio', ia.start_date
               ) as fila
          from public.actividad_trazas t
          join public.intervals_activities ia on ia.id = t.actividad_id and ia.athlete_id = t.athlete_id
         where t.athlete_id = p_athlete_id
           and t.updated_at >= p_desde
         order by t.updated_at desc
         limit least(greatest(coalesce(p_limite, 30), 1), 60)
      ) x
  ), '[]'::jsonb);
end;
$function$;

-- La misma escritura que `segmento_pasos_reemplazar`, sin sesión: antes
-- comprueba que la traza es de ESE atleta y que el segmento le toca (es suyo o
-- de su entrenador). Devuelve cuántos quedan; -1 si algo no es suyo.
create or replace function public.icu_traida_pasos(
  p_secret text,
  p_athlete_id uuid,
  p_segmento_id uuid,
  p_actividad_id text,
  p_pasos jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  perform private.assert_webhook_secret('icu_traida', p_secret);
  if not exists (
    select 1 from public.actividad_trazas t
     where t.actividad_id = p_actividad_id and t.athlete_id = p_athlete_id
  ) or not exists (
    select 1 from public.segmentos s
     where s.id = p_segmento_id
       and (s.athlete_id = p_athlete_id
            or s.coach_id = (select a.coach_id from public.athletes a where a.id = p_athlete_id))
  ) then
    return -1;
  end if;
  return public.segmento_pasos_reemplazar(p_segmento_id, p_actividad_id, p_pasos);
end;
$function$;

revoke all on function public.icu_traida_segmentos(text, uuid) from public;
revoke all on function public.icu_traida_trazas_recientes(text, uuid, timestamptz, integer) from public;
revoke all on function public.icu_traida_pasos(text, uuid, uuid, text, jsonb) from public;
grant execute on function public.icu_traida_segmentos(text, uuid) to anon, authenticated;
grant execute on function public.icu_traida_trazas_recientes(text, uuid, timestamptz, integer) to anon, authenticated;
grant execute on function public.icu_traida_pasos(text, uuid, uuid, text, jsonb) to anon, authenticated;

commit;
