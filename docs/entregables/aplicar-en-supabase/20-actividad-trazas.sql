-- =============================================================================
-- LA TRAZA RESUMIDA DE CADA ACTIVIDAD CON GPS (18-nov-2026, «Mis rutas» fase 2,
-- etapa F0). Diseño: `docs/specs/mis-rutas/FASE2-MAPA-3D.md` y el contrato de
-- `docs/specs/tramos-propios/propuesta.md` §2.2.
--
-- POR QUÉ. Para pintar TODAS las trazas de un atleta en un mapa no se pueden
-- leer sus series (`intervals_activity_details.streams`, ~5.200 puntos y ~60 KB
-- por actividad). Y para medir un segmento («Mis segmentos», la etapa
-- siguiente) hace falta, en cada vértice, el tiempo, la distancia y unos
-- acumulados. Esta tabla guarda eso, UNA fila por actividad con recorrido,
-- la misma forma venga de donde venga.
--
-- QUÉ CREA
--   1. `public.actividad_trazas`:
--        · `actividad_id`: el id de la FUENTE (`i…` de intervals.icu o
--          `tp-<uuid>` de TrainingPeaks), como en `actividad_clima`. Sin clave
--          foránea a la actividad (son dos tablas de origen); sí al atleta,
--          que es quien decide la RLS y con quien se borra en cascada;
--        · `polilinea`: los vértices (formato de Google, precisión 5). Es lo
--          único que lee el mapa;
--        · `canales`: un objeto con cada canal como TEXTO codificado
--          (diferencias en base 32, el truco de la polilínea): `t_s`, `d_m` y
--          `mov_s` siempre; `alt_m`, `trabajo_j`, `np4`, `latidos`, `ciclos`
--          si la actividad los trae. Lo escribe y lo lee
--          `lib/actividades/traza-resumida.ts` (el mismo fichero en las dos
--          apps). Unos 8,5 KB por hora de salida;
--        · la caja (`min_lat`…`max_lon`), en columnas e indexada por atleta:
--          el prefiltro de «¿esta salida pasó por este segmento?».
--      Hoy solo se escriben las de intervals.icu. Las de TrainingPeaks siguen
--      en `trainingpeaks_detalle.detalle->>'traza'` (solo la línea, sin
--      tiempo) hasta que se reimporten sus .FIT.
--   2. `public.icu_traida_traza`: la escritura de la traída SIN sesión (cron y
--      «traer al momento»), SECURITY DEFINER con el secreto `icu_traida`, el
--      patrón de `icu_traida_detalle` (20261026160000).
--
-- RLS (patrón rápido de `20261108160000_rendimiento_timeouts.sql`: los ids del
-- usuario en un array, UNA vez por consulta):
--   · el atleta lee, guarda, cambia y borra las SUYAS;
--   · el entrenador, las de SUS atletas (la app del entrenador también trae
--     actividades con su sesión, y medirá sus tramos sobre ellas);
--   · al guardar, la actividad tiene que existir y ser de ese atleta;
--   · `anon`, nada. Nadie del grupo las ve: no hay policy que lo permita.
--
-- SOLO CREA: ni un borrado, ni cambios en nada que exista (vale por el MCP de
-- Supabase). Las dos funciones `fn_mis_atletas_*` se vuelven a declarar
-- IDÉNTICAS a como ya están (como hizo `20261108170000_picos_persistidos.sql`)
-- para que este fichero se pueda pegar solo. Se puede pegar dos veces.
--
-- ORDEN DE DESPLIEGUE: da igual. Sin la tabla, las apps siguen trayendo
-- actividades igual y no guardan traza (lo registran una vez); el mapa de Nexo
-- pinta entonces solo las trazas de TrainingPeaks. Las actividades que YA
-- están guardadas no ganan su traza solas: `npm run trazas:rellenar` (en
-- entrenos-online; en seco por defecto) las calcula de sus series.
--
-- PRUEBA: `lib/actividades/migracion-actividad-trazas.test.ts` la ejecuta de
-- verdad sobre Postgres en memoria (PGlite).
--
-- CÓMO REVERTIR (a mano, en el editor de SQL; aquí no se escribe la orden para
-- que el fichero no lleve ni una, ni en un comentario): quitar la función
-- public.icu_traida_traza(text, uuid, text, jsonb) y la tabla
-- public.actividad_trazas. El mapa de Nexo vuelve a pintar solo lo de
-- TrainingPeaks; nada más la lee.
-- =============================================================================

begin;

-- Los ids de atleta del usuario, UNA vez por consulta (idénticas a 8-rendimiento y 9-picos).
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

-- ───────────────────────────────────────────────────────────────── La tabla

create table if not exists public.actividad_trazas (
  -- `i…` (intervals.icu) o `tp-<uuid>` (TrainingPeaks): el id de la fuente (`lib/actividades/fusion.ts`).
  actividad_id text primary key,
  athlete_id   uuid not null references public.athletes(id) on delete cascade,
  -- La versión del contrato (`TRAZA_RESUMIDA.version`): quien lee una que no entiende, la ignora.
  version      smallint not null default 1 check (version between 1 and 99),
  polilinea    text not null check (char_length(polilinea) between 4 and 60000),
  canales      jsonb not null,
  min_lat      double precision not null check (min_lat between -90 and 90),
  min_lon      double precision not null check (min_lon between -180 and 180),
  max_lat      double precision not null check (max_lat between -90 and 90),
  max_lon      double precision not null check (max_lon between -180 and 180),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),

  constraint actividad_trazas_id_valido
    check (actividad_id ~ '^(i[0-9]+|tp-[0-9a-f-]{36})$'),
  constraint actividad_trazas_caja_ordenada
    check (min_lat <= max_lat and min_lon <= max_lon),
  -- El tiempo, la distancia y el tiempo grabando van siempre; cada canal es un texto.
  constraint actividad_trazas_canales_validos
    check (
      jsonb_typeof(canales) = 'object'
      -- Con `coalesce`: sin él, una clave que falta da NULL y un CHECK con NULL pasa.
      and coalesce(jsonb_typeof(canales -> 't_s'), '') = 'string'
      and coalesce(jsonb_typeof(canales -> 'd_m'), '') = 'string'
      and coalesce(jsonb_typeof(canales -> 'mov_s'), '') = 'string'
    ),
  -- Un tope de sentido común: 8 h de salida son ~70 KB.
  constraint actividad_trazas_acotada
    check (pg_column_size(canales) <= 262144)
);

comment on table public.actividad_trazas is
  'Traza resumida de cada actividad con GPS (una por actividad, de cualquier fuente): polilínea + canales '
  'acumulados por vértice (tiempo, distancia, trabajo, pulso…) + caja. La escribe y la lee '
  'lib/actividades/traza-resumida.ts. La ven el atleta y su entrenador; nunca el grupo.';

-- Por atleta (el mapa) y, dentro, por la caja (el prefiltro de los segmentos).
create index if not exists actividad_trazas_atleta_caja
  on public.actividad_trazas (athlete_id, min_lat, max_lat);

-- `updated_at` al cambiar la fila.
create or replace function public.actividad_trazas_actualizada()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace trigger actividad_trazas_actualizada
  before update on public.actividad_trazas
  for each row execute function public.actividad_trazas_actualizada();

-- ───────────────────────────────────────────────────────────────── La RLS

alter table public.actividad_trazas enable row level security;

do $$
declare
  v_atleta constant text := 'athlete_id = any ((select public.fn_mis_atletas_ids())::uuid[])';
  v_coach  constant text := 'athlete_id = any ((select public.fn_mis_atletas_gestionados_ids())::uuid[])';
  -- La actividad existe y es de ese atleta (se lee con la RLS de quien guarda).
  v_suya   constant text :=
    '(exists (select 1 from public.intervals_activities ia '
    '          where ia.id = actividad_trazas.actividad_id and ia.athlete_id = actividad_trazas.athlete_id) '
    ' or exists (select 1 from public.trainingpeaks_activities t '
    '          where t.id = actividad_trazas.actividad_id and t.athlete_id = actividad_trazas.athlete_id))';
  v_quien  text;
  v_regla  text;
begin
  foreach v_quien in array array['athlete', 'coach'] loop
    v_regla := case v_quien when 'athlete' then v_atleta else v_coach end;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'actividad_trazas'
                    and policyname = format('actividad_trazas_%s_select', v_quien)) then
      execute format('create policy actividad_trazas_%s_select on public.actividad_trazas for select to authenticated using (%s)', v_quien, v_regla);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'actividad_trazas'
                    and policyname = format('actividad_trazas_%s_insert', v_quien)) then
      execute format('create policy actividad_trazas_%s_insert on public.actividad_trazas for insert to authenticated with check (%s and %s)', v_quien, v_regla, v_suya);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'actividad_trazas'
                    and policyname = format('actividad_trazas_%s_update', v_quien)) then
      execute format('create policy actividad_trazas_%s_update on public.actividad_trazas for update to authenticated using (%s) with check (%s and %s)', v_quien, v_regla, v_regla, v_suya);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'actividad_trazas'
                    and policyname = format('actividad_trazas_%s_delete', v_quien)) then
      execute format('create policy actividad_trazas_%s_delete on public.actividad_trazas for delete to authenticated using (%s)', v_quien, v_regla);
    end if;
  end loop;
end;
$$;

revoke all on public.actividad_trazas from anon, authenticated;
grant select, insert, update, delete on public.actividad_trazas to authenticated;
grant all on public.actividad_trazas to service_role;
revoke all on function public.actividad_trazas_actualizada() from public, anon;

-- ─────────────────────────────────────────────── La traída sin sesión

-- Guarda (o sustituye) la traza de UNA actividad de intervals.icu del atleta.
-- `p_traza` es la fila que arma `filaDeLaTraza` (lib/actividades/traza-resumida.ts);
-- su `actividad_id` y su `athlete_id` no se usan: mandan los parámetros.
-- Devuelve si la guardó (false = la actividad no es de ese atleta).
create or replace function public.icu_traida_traza(
  p_secret text,
  p_athlete_id uuid,
  p_activity_id text,
  p_traza jsonb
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

  insert into public.actividad_trazas as t
    (actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon)
  values (
    p_activity_id,
    p_athlete_id,
    coalesce((p_traza ->> 'version')::smallint, 1),
    p_traza ->> 'polilinea',
    p_traza -> 'canales',
    (p_traza ->> 'min_lat')::double precision,
    (p_traza ->> 'min_lon')::double precision,
    (p_traza ->> 'max_lat')::double precision,
    (p_traza ->> 'max_lon')::double precision
  )
  on conflict (actividad_id) do update set
    version = excluded.version,
    polilinea = excluded.polilinea,
    canales = excluded.canales,
    min_lat = excluded.min_lat,
    min_lon = excluded.min_lon,
    max_lat = excluded.max_lat,
    max_lon = excluded.max_lon
  where t.athlete_id = excluded.athlete_id;
  return true;
end;
$function$;

revoke all on function public.icu_traida_traza(text, uuid, text, jsonb) from public;
grant execute on function public.icu_traida_traza(text, uuid, text, jsonb) to anon, authenticated;

commit;
