-- =============================================================================
-- Actividades de varias fuentes · 3.ª fuente: TrainingPeaks (SIN APLICAR)
-- =============================================================================
--
-- ⚠ APLICAR DESPUÉS DE DESPLEGAR las dos apps (entrenos-online y entrenos-atleta)
--   con la rama `f2a-tp-actividades`, y DESPUÉS de 20261014130100
--   (`tp_importaciones`, a la que apunta la clave foránea de aquí). El código
--   nuevo funciona SIN esta migración: `lib/actividades/leer.ts` trata la tabla
--   que falta como una fuente vacía y no se queja; el viejo no sabe que existe.
--   Aplicarla antes de desplegar es inofensivo para el CTL (la tabla nace
--   vacía), pero el código viejo no leería nunca lo que se importe en ella.
--
-- QUÉ
--   `public.trainingpeaks_activities`: lo HECHO que el entrenador importa de las
--   descargas de TrainingPeaks de sus atletas (`workouts.csv`), como tercera
--   fuente de `lib/actividades/` junto a `strava_activities` e
--   `intervals_activities`. Una fila = una sesión hecha (filas con
--   `TimeTotalInHours` > 0; los planes y los «Day Off» no entran).
--
--   · `id` texto `tp-<uuid>`: el prefijo es lo que distingue sus ids de los de
--     Strava (solo dígitos) y de intervals.icu (`i` + dígitos).
--   · `importacion_id` → `tp_importaciones` ON DELETE CASCADE: DESHACER una
--     importación es borrar por sello; no hay foto del estado anterior.
--   · `huella` única por atleta: importar dos veces lo mismo no duplica (ver
--     `lib/importacion-tp/huella.ts`).
--   · `workout_day` es lo único fiable de su comienzo: TrainingPeaks no da hora.
--     `start_date_local` es la MEDIANOCHE UTC de ese día, calculada por la base
--     (columna generada), para que toda la maquinaria que ordena, filtra y
--     agrupa por `start_date_local` (el PMC cuenta cada actividad en el día de
--     los 10 primeros caracteres de esa fecha) funcione igual que con las otras
--     fuentes, sin inventar una hora que no existe. La pantalla sabe que no hay
--     hora (`Actividad.sin_hora`).
--   · Las columnas medidas llevan los MISMOS nombres y tipos que
--     `strava_activities` (`name`, `moving_time_s`, `distance_m`,
--     `average_heartrate`, `max_heartrate`, `average_watts`, `max_watts`,
--     `kilojoules`, `average_speed_ms`, `max_speed`, `average_cadence`,
--     `tss`, `if_factor`): la fusión lee unas y otras con el mismo código.
--     Solo `max_cadence` no tiene hermana en Strava.
--   · Lo que declara el atleta: `rpe`, `sensacion`, `comentario_atleta`,
--     `comentario_entrenador`.
--   · `tss` / `if_factor` son NUESTROS: los escribe el recálculo del TSS con los
--     umbrales del atleta (`backfillTssForAthlete`), solo cuando esta fila va
--     sola. `tss_tp` / `if_tp` son lo que calculó TrainingPeaks en su día: solo
--     referencia, nunca entran en la carga (`TSS_RESPALDO_TP = false`).
--   · `datos` guarda la fila ENTERA del CSV (las columnas de la lista firmada del
--     consentimiento, `COLUMNAS_TP`).
--
-- POR QUÉ NO `intervals_activities` (decisión del 14-oct, propuesta §3.1)
--   Sus triggers marcarían «hechas» asignaciones con filas históricas; su
--   `source` es la plataforma dentro de intervals.icu y la lee la licencia de
--   Strava; su detección por comienzo ± 20 min no vale sin hora; y su dueño es
--   la traída de intervals.icu. Aquí NO hay triggers: una fila de TrainingPeaks
--   nunca marca «hecho» una asignación (es anterior al plan; en el solape ya lo
--   hace Strava).
--
-- RLS Y PERMISOS
--   · Entrenador (`fn_athlete_managed_by_coach`): todo lo que dan los permisos.
--   · Atleta (`fn_athlete_is_self`): leer sus filas y actualizar solo `tss` e
--     `if_factor`. Sin eso el recálculo de la app del atleta daría 204 con cero
--     filas (RLS no avisa): el fallo mudo que `metrics-backfill` cuenta como
--     `blocked`.
--   · Permisos de tabla: `select, insert, delete` a `authenticated`; UPDATE solo
--     de las columnas `(tss, if_factor)` (patrón de 20260802192326); nada a
--     `anon`. El resto de la fila no se edita: se importa o se deshace.
--
-- PRUEBA (14-oct-2026, solo lecturas en producción):
--   · `to_regclass('public.trainingpeaks_activities')` → null (no existía) y
--     `to_regclass('public.tp_importaciones')` → existe (la FK es válida).
--   · `timezone(text, timestamp)` y el cast `date → timestamp` son IMMUTABLE
--     (`pg_proc.provolatile = 'i'`), así que la columna generada es válida.
--   · Tipos de las columnas medidas leídos de `strava_activities` en producción
--     (`numeric`; `moving_time_s integer`; `tss numeric(8,2)`; `if_factor
--     numeric(4,3)`).
--
-- IDEMPOTENTE: `create ... if not exists`, `drop policy if exists`.
--
-- CÓMO REVERTIR
--   drop table if exists public.trainingpeaks_activities;
--   (el CTL vuelve a no contar las sesiones de TrainingPeaks; las filas de
--    Strava e intervals.icu no se tocan, y ninguna guarda TSS por culpa de esta
--    tabla: el TSS de una actividad fundida vive en su fila viva.)
-- =============================================================================

begin;

create table if not exists public.trainingpeaks_activities (
  id text primary key default ('tp-' || gen_random_uuid()::text)
    check (id like 'tp-%'),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  importacion_id uuid not null references public.tp_importaciones(id) on delete cascade,
  -- (atleta, día, tipo, título normalizado, orden en el fichero): ver huella.ts.
  huella text not null check (char_length(btrim(huella)) > 0),
  workout_day date not null,
  -- Medianoche UTC de `workout_day`: ordena y agrupa, no es una hora real.
  start_date_local timestamptz generated always as ((workout_day::timestamp) at time zone 'UTC') stored,
  -- En el vocabulario de Strava (Ride, Run, Swim, WeightTraining, Workout…).
  sport_type text not null,

  name text,
  -- La duración total de TrainingPeaks (`TimeTotalInHours` × 3600).
  moving_time_s integer,
  distance_m numeric,
  average_heartrate numeric,
  max_heartrate numeric,
  average_watts numeric,
  max_watts numeric,
  kilojoules numeric,
  average_speed_ms numeric,
  max_speed numeric,
  average_cadence numeric,
  max_cadence numeric,

  -- Lo que declara el atleta.
  rpe numeric,
  sensacion numeric,
  comentario_atleta text,
  comentario_entrenador text,

  -- NUESTROS (los escribe el recálculo, solo cuando esta fila va sola).
  tss numeric(8,2),
  if_factor numeric(4,3),
  -- Los de TrainingPeaks: referencia, nunca carga.
  tss_tp numeric,
  if_tp numeric,

  datos jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint trainingpeaks_activities_huella_unica unique (athlete_id, huella)
);

comment on table public.trainingpeaks_activities is
  'Lo hecho que el entrenador importa de TrainingPeaks: tercera fuente de lib/actividades/ junto a Strava e intervals.icu. Sin hora (solo workout_day) y sin triggers: nunca marca hecha una asignación. Se borra por sello (importacion_id) al deshacer la importación.';
comment on column public.trainingpeaks_activities.start_date_local is
  'Medianoche UTC de workout_day (generada). Ordena y agrupa como en las otras fuentes; NO es una hora real: la pantalla no la pinta (Actividad.sin_hora).';
comment on column public.trainingpeaks_activities.tss is
  'NUESTRO TSS (computeTSS con los umbrales del atleta) cuando esta fila va sola. Si tiene gemela viva (Strava / intervals.icu), el TSS vive en la fila viva y este queda null.';
comment on column public.trainingpeaks_activities.tss_tp is
  'El TSS que calculó TrainingPeaks con SUS umbrales de entonces: referencia, nunca entra en la carga (TSS_RESPALDO_TP = false en lib/actividades/reglas.ts).';
comment on column public.trainingpeaks_activities.datos is
  'La fila entera del workouts.csv (solo las columnas de la lista firmada, COLUMNAS_TP en lib/importacion-tp/filas.ts).';

-- (athlete_id, huella) ya tiene su índice único; estos dos son los de lectura.
create index if not exists trainingpeaks_activities_athlete_date_idx
  on public.trainingpeaks_activities (athlete_id, start_date_local);

-- Deshacer una importación borra por sello.
create index if not exists trainingpeaks_activities_importacion_idx
  on public.trainingpeaks_activities (importacion_id);

-- RLS --------------------------------------------------------------------------
alter table public.trainingpeaks_activities enable row level security;

drop policy if exists trainingpeaks_activities_coach_all on public.trainingpeaks_activities;
create policy trainingpeaks_activities_coach_all
  on public.trainingpeaks_activities
  for all
  to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists trainingpeaks_activities_athlete_select on public.trainingpeaks_activities;
create policy trainingpeaks_activities_athlete_select
  on public.trainingpeaks_activities
  for select
  to authenticated
  using (public.fn_athlete_is_self(athlete_id));

drop policy if exists trainingpeaks_activities_athlete_update on public.trainingpeaks_activities;
create policy trainingpeaks_activities_athlete_update
  on public.trainingpeaks_activities
  for update
  to authenticated
  using (public.fn_athlete_is_self(athlete_id))
  with check (public.fn_athlete_is_self(athlete_id));

-- Permisos de tabla ------------------------------------------------------------
-- Supabase da todo a anon y authenticated por defecto en las tablas nuevas de
-- `public`: se quita y se concede solo lo que el producto hace.
revoke all on table public.trainingpeaks_activities from anon, authenticated;

grant select, insert, delete on table public.trainingpeaks_activities to authenticated;
-- El único UPDATE legítimo: el recálculo del TSS (de la app del entrenador y de
-- la del atleta). Por columna, como en strava_activities.
grant update (tss, if_factor) on table public.trainingpeaks_activities to authenticated;

commit;
