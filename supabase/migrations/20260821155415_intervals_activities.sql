-- Lo que el atleta ENTRENA, traído por intervals.icu.
--
-- POR QUÉ UNA SEGUNDA FUENTE Y NO SOLO STRAVA:
--  1. intervals.icu ya ingiere de Garmin, COROS, Wahoo, Polar, Suunto, Zwift y
--     Concept2. Una sola integración cubre los relojes que Strava solo ve de
--     rebote — y los ve degradados (sin vueltas ni streams).
--  2. Cobertura de riesgo. La licencia de Strava (§2.3, §5.2 y §5.3) choca de
--     frente con este producto: prohíbe enseñarle a un tercero —el entrenador—
--     los datos de un usuario, prohíbe apoyar a competidores (y Strava vende
--     planes desde que compró Runna) y prohíbe meter sus datos en el contexto
--     de un LLM, que es exactamente lo que hace el copiloto. Ver
--     docs/specs/apis-integracion/dispositivos-y-lectura.md §3.
--
-- POR QUÉ UNA TABLA APARTE Y NO METERLO EN `strava_activities`: esa tabla tiene
-- por clave primaria el id de Strava (bigint) y la escribe su webhook. Mezclar
-- ahí otra fuente rompería su upsert y dejaría la tabla mintiendo sobre lo que
-- es. Conviven, y quien lea las dos deduplica (`lib/intervals/dedupe.ts`).
--
-- Los nombres de los campos salen de su OpenAPI (https://intervals.icu/api/v1/docs,
-- modelo `Activity`, 183 campos). Aquí se guarda el subconjunto que la app usa;
-- lo demás se puede volver a pedir cuando haga falta.

create table if not exists public.intervals_activities (
  -- Su id es TEXTO (tipo "i77181234"), no un número. No hacemos aritmética con él.
  id text primary key,
  athlete_id uuid not null references public.athletes(id) on delete cascade,

  -- De qué plataforma vino DENTRO de intervals.icu: STRAVA, GARMIN_CONNECT,
  -- COROS, WAHOO, POLAR, SUUNTO, ZWIFT, UPLOAD, MANUAL… Es lo que permite
  -- saber si una actividad ya la tenemos por Strava.
  source text,
  -- Id en la plataforma de origen. Para las de Strava es su id de actividad, y
  -- por eso es la clave de deduplicado EXACTA (el resto es aproximación).
  external_id text,

  start_date timestamptz,
  start_date_local timestamptz not null,
  type text,
  name text,
  description text,

  distance_m numeric,
  moving_time_s integer,
  elapsed_time_s integer,
  total_elevation_gain numeric,
  average_speed numeric,
  average_heartrate integer,
  max_heartrate integer,
  average_watts integer,
  weighted_average_watts integer,
  average_cadence numeric,
  calories integer,
  pool_length numeric,
  trainer boolean,
  device_name text,

  -- Su carga y su intensidad, ya calculadas por ellos con los umbrales del
  -- atleta. Se guardan como vienen: son SUYAS, no nuestras (nuestro TSS se
  -- calcula aparte, y contrastarlos es justamente lo interesante).
  training_load integer,
  intensity numeric,

  -- Deduplicado y emparejado con el plan.
  matched_strava_id bigint references public.strava_activities(id) on delete set null,
  matched_assignment_id uuid references public.workout_assignments(id) on delete set null,

  fetched_at timestamptz not null default now()
);

comment on table public.intervals_activities is
  'Actividades traídas de intervals.icu (que a su vez las recibe de Garmin, COROS, Wahoo, Polar, Suunto, Zwift…). Segunda fuente que CONVIVE con strava_activities; el deduplicado vive en lib/intervals/dedupe.ts.';
comment on column public.intervals_activities.source is
  'Plataforma de origen dentro de intervals.icu (su enum: STRAVA, UPLOAD, MANUAL, GARMIN_CONNECT, OAUTH_CLIENT, DROPBOX, POLAR, SUUNTO, COROS, WAHOO, ZWIFT, ZEPP, CONCEPT2, HUAWEI).';
comment on column public.intervals_activities.external_id is
  'Id en la plataforma de origen. Cuando source = STRAVA suele ser el id de Strava: deduplicado exacto contra strava_activities.';
comment on column public.intervals_activities.matched_strava_id is
  'La misma sesión ya guardada por Strava, si la hay. Nulo = solo la tenemos por intervals.icu.';
comment on column public.intervals_activities.training_load is
  'Carga calculada por intervals.icu con SUS umbrales. No es nuestro TSS: se guarda para poder compararlos, no para sustituirlo.';

create index if not exists intervals_activities_athlete_fecha_idx
  on public.intervals_activities (athlete_id, start_date_local desc);

create index if not exists intervals_activities_dedupe_idx
  on public.intervals_activities (athlete_id, source, external_id);

alter table public.intervals_activities enable row level security;

-- Mismo reparto que `strava_activities`: el atleta y su entrenador. La
-- diferencia es que aquí `auth.uid()` va envuelto en un subselect, para que
-- Postgres lo evalúe UNA vez y no por fila (el initplan que ya costó caro).
create policy intervals_activities_coach_all
  on public.intervals_activities
  for all
  to authenticated
  using (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.coach_id = (select auth.uid())
    )
  );

-- El atleta ESCRIBE, no solo lee: la traída de actividades corre en SU app,
-- con su sesión y su permiso de intervals.icu (igual que el sync de Strava).
-- Es lo contrario que `strava_activities`, donde escribe el webhook con la
-- clave de servicio — aquí no hay webhook todavía porque su alta de OAuth es
-- la que lo habilita.
create policy intervals_activities_athlete_all
  on public.intervals_activities
  for all
  to authenticated
  using (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.user_id = (select auth.uid())
    )
  );
