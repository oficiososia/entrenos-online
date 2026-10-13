-- =============================================================================
-- Actividades de varias fuentes · 1/2 — intervals.icu guarda lo máximo de su API
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR las dos apps con la rama
--   `actividades-multifuente` (entrenos-online y entrenos-atleta). El código
--   nuevo funciona con y sin esta migración (`lib/actividades/leer.ts` y la
--   traída de intervals.icu repiten sin las columnas nuevas si faltan); el
--   viejo no las usa. ANTES de 20261013100100, que las necesita.
--
-- QUÉ
--   1. Columnas nuevas en `intervals_activities`:
--        · `tss`, `if_factor` — NUESTRO TSS cuando esta fila es la
--          representante de la actividad (no tiene gemela de Strava). Lo
--          escriben la traída de intervals.icu y `backfillTssForAthlete`.
--        · `manual_pair` — emparejado a mano con una sesión (como en Strava).
--        · `strava_id` — el id de Strava que intervals.icu conoce: casa EXACTO
--          con `strava_activities` (sin heurística).
--        · resúmenes que la tabla no guardaba y su API sí da: `max_speed`,
--          `max_watts`, `kilojoules`, `has_heartrate`, `device_watts`,
--          `commute`, `perceived_exertion`, `feel`, `trimp`, `decoupling`,
--          `efficiency_factor`, `polarization_index`, `lap_count`,
--          `timezone`, `sub_type`.
--        · `datos` (jsonb) — la actividad ENTERA tal como la da su API (≈180
--          campos), para no tener que volver a pedirla cuando haga falta otro.
--   2. `intervals_activity_details` — el detalle (como `strava_activity_details`):
--      zonas de pulso y potencia (en la forma {min,max,time} de Strava),
--      tiempos por zona de ritmo, streams compactados a 1 s y vueltas.
--      RLS: el atleta y su entrenador, como `intervals_activities`.
--   3. Índice para la gemela (`matched_strava_id`) y para el emparejado.
--
-- POR QUÉ
--   Decisión del dueño (2026-10-13): intervals.icu es la única vía al reloj del
--   atleta, y el motor debe sacar el máximo de cada fuente. Hasta hoy la tabla
--   se ESCRIBÍA (botón «Sincronizar») y nadie la leía; ahora toda lectura de
--   actividades pasa por `lib/actividades/` y funde las dos fuentes. Diseño:
--   docs/specs/actividades-multifuente/diseno.md.
--
-- PRUEBA (2026-10-13, antes de aplicar): `intervals_activities` tiene 0 filas;
--   `strava_activities` 87 (1 atleta). Nada que migrar: solo esquema.
--
-- IDEMPOTENTE: `add column if not exists`, `create table if not exists`,
--   `create index if not exists`, políticas con `drop policy if exists`.
--
-- CÓMO REVERTIR
--   drop table if exists public.intervals_activity_details;
--   drop index if exists public.intervals_activities_matched_strava_idx;
--   drop index if exists public.intervals_activities_matched_assignment_idx;
--   drop index if exists public.intervals_activities_strava_id_idx;
--   alter table public.intervals_activities
--     drop column if exists tss, drop column if exists if_factor,
--     drop column if exists manual_pair, drop column if exists strava_id,
--     drop column if exists max_speed, drop column if exists max_watts,
--     drop column if exists kilojoules, drop column if exists has_heartrate,
--     drop column if exists device_watts, drop column if exists commute,
--     drop column if exists perceived_exertion, drop column if exists feel,
--     drop column if exists trimp, drop column if exists decoupling,
--     drop column if exists efficiency_factor, drop column if exists polarization_index,
--     drop column if exists lap_count, drop column if exists timezone,
--     drop column if exists sub_type, drop column if exists datos;
--   (revertir antes 20261013100100 si se aplicó: sus funciones leen `tss`.)
-- =============================================================================

begin;

-- 1. Columnas ------------------------------------------------------------------
alter table public.intervals_activities
  add column if not exists tss numeric,
  add column if not exists if_factor numeric,
  add column if not exists manual_pair boolean not null default false,
  add column if not exists strava_id text,
  add column if not exists max_speed numeric,
  add column if not exists max_watts integer,
  add column if not exists kilojoules numeric,
  add column if not exists has_heartrate boolean,
  add column if not exists device_watts boolean,
  add column if not exists commute boolean,
  add column if not exists perceived_exertion numeric,
  add column if not exists feel integer,
  add column if not exists trimp numeric,
  add column if not exists decoupling numeric,
  add column if not exists efficiency_factor numeric,
  add column if not exists polarization_index numeric,
  add column if not exists lap_count integer,
  add column if not exists timezone text,
  add column if not exists sub_type text,
  add column if not exists datos jsonb;

comment on column public.intervals_activities.tss is
  'NUESTRO TSS (lib/strava/metrics.ts computeTSS sobre la actividad fundida) cuando esta fila es la representante (sin gemela de Strava). Si la tiene, el TSS vive en strava_activities.tss.';
comment on column public.intervals_activities.manual_pair is
  'Emparejada a mano con su sesión: el emparejado automático no la toca.';
comment on column public.intervals_activities.strava_id is
  'Id de Strava que intervals.icu conoce para esta actividad: deduplicado EXACTO contra strava_activities.';
comment on column public.intervals_activities.datos is
  'La actividad entera tal como la da GET /athlete/{id}/activities de intervals.icu (sin los arrays pesados de gráfico).';
comment on column public.intervals_activities.matched_strava_id is
  'La misma sesión guardada por Strava. Con esto puesto, la fila NO es una actividad por sí misma: es una fuente más de la de Strava (lib/actividades/).';

-- 2. El detalle ----------------------------------------------------------------
create table if not exists public.intervals_activity_details (
  activity_id text primary key
    references public.intervals_activities(id) on delete cascade,
  -- [{min,max,time}] — la forma de `strava_activity_details`, en lpm.
  hr_zone_buckets jsonb,
  -- [{min,max,time}] — en vatios (sus zonas en % del FTP × su FTP).
  power_zone_buckets jsonb,
  -- Segundos por zona de ritmo, tal cual (`pace_zone_times`).
  pace_zone_times jsonb,
  -- Compactados a 1 s (lib/actividades/streams.ts), como los de Strava.
  streams jsonb,
  -- Sus intervalos/vueltas (`/activity/{id}/intervals`) con la forma de las vueltas de Strava.
  laps jsonb,
  updated_at timestamptz not null default now()
);

comment on table public.intervals_activity_details is
  'Detalle de una actividad de intervals.icu (zonas, streams, vueltas): la pareja de strava_activity_details. Lo escribe la traída de la app del atleta.';

alter table public.intervals_activity_details enable row level security;

drop policy if exists intervals_activity_details_coach_all on public.intervals_activity_details;
create policy intervals_activity_details_coach_all
  on public.intervals_activity_details
  for all
  to authenticated
  using (
    exists (
      select 1
        from public.intervals_activities ia
        join public.athletes a on a.id = ia.athlete_id
       where ia.id = intervals_activity_details.activity_id
         and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
        from public.intervals_activities ia
        join public.athletes a on a.id = ia.athlete_id
       where ia.id = intervals_activity_details.activity_id
         and a.coach_id = (select auth.uid())
    )
  );

-- El atleta ESCRIBE: la traída corre en su app, con su sesión (igual que la
-- tabla madre).
drop policy if exists intervals_activity_details_athlete_all on public.intervals_activity_details;
create policy intervals_activity_details_athlete_all
  on public.intervals_activity_details
  for all
  to authenticated
  using (
    exists (
      select 1
        from public.intervals_activities ia
        join public.athletes a on a.id = ia.athlete_id
       where ia.id = intervals_activity_details.activity_id
         and a.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
        from public.intervals_activities ia
        join public.athletes a on a.id = ia.athlete_id
       where ia.id = intervals_activity_details.activity_id
         and a.user_id = (select auth.uid())
    )
  );

-- 3. Índices -------------------------------------------------------------------
create index if not exists intervals_activities_matched_strava_idx
  on public.intervals_activities (matched_strava_id)
  where matched_strava_id is not null;

create index if not exists intervals_activities_matched_assignment_idx
  on public.intervals_activities (matched_assignment_id)
  where matched_assignment_id is not null;

create index if not exists intervals_activities_strava_id_idx
  on public.intervals_activities (athlete_id, strava_id)
  where strava_id is not null;

commit;
