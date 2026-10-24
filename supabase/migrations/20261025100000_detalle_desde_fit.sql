-- =============================================================================
-- El detalle de una actividad sin Strava: lo que se guarda del .FIT y el clima (SIN APLICAR)
-- =============================================================================
--
-- ⚠ SIN APLICAR. La aplica el dueño en el editor SQL de Supabase. Va DESPUÉS de
--   20261014140000 (`trainingpeaks_activities`), 20261014130100
--   (`tp_importaciones`) y 20261024180000 (fuera Strava). ADITIVA: dos tablas
--   nuevas; no toca ninguna existente.
--
--   Sin ella, el código nuevo:
--     · el detalle de una sesión de intervals.icu sale igual (se calcula de sus
--       streams, que ya están en `intervals_activity_details`);
--     · el de una sesión que solo llega por TrainingPeaks no tiene mapa ni
--       parciales (no hay dónde se guardaron), pero sí sus marcas
--       (`trainingpeaks_mmp`);
--     · el clima se pide a Open-Meteo cada vez que se abre la actividad y no se
--       guarda;
--     · el IMPORTADOR guarda la potencia como siempre y se salta el detalle
--       (avisa en el registro; la importación no falla por esto).
--
-- QUÉ
--   1. `public.trainingpeaks_detalle`: el DETALLE RECONSTRUIDO de una sesión
--      importada de TrainingPeaks, calculado EN EL NAVEGADOR del entrenador de
--      su fichero .FIT (`lib/importacion-tp/fichero-de-entreno.ts` →
--      `lib/actividades/detalle-reconstruido.ts`): la salida (instante y
--      posición), la traza simplificada (polilínea, ≤ 500 puntos), el perfil
--      de altitud (≤ 200 puntos) y el desnivel, los parciales por km / 5 km,
--      las vueltas del reloj y los largos de natación. Unos KB por sesión; la
--      serie entera NUNCA llega a la base (12 meses de ficheros son cientos
--      de MB). Mismo patrón que `trainingpeaks_mmp` (20261015150000): su
--      SELLO de importación, sin UPDATE, en cascada con la sesión.
--   2. `public.actividad_clima`: el clima de la hora de la salida de CUALQUIER
--      actividad (`i…` de intervals.icu o `tp-…` de TrainingPeaks), pedido a
--      Open-Meteo y GUARDADO: el reanálisis se recalcula y dentro de seis meses
--      no daría el mismo número (`lib/actividades/clima-queries.ts`). ~300 B.
--      Sin clave foránea a la actividad (son dos tablas de origen); sí al
--      atleta, que es lo que decide la RLS.
--
-- RLS Y PERMISOS
--   trainingpeaks_detalle (como `trainingpeaks_mmp`):
--     · Entrenador: lo de sus atletas (`fn_athlete_managed_by_coach` sobre el
--       atleta de la sesión); al insertar, el sello tiene que ser una
--       importación SUYA.
--     · Atleta (`fn_athlete_is_self`): leer lo suyo.
--     · `select, insert, delete` a `authenticated`; sin UPDATE; nada a `anon`.
--   actividad_clima:
--     · Entrenador y atleta: leer y GUARDAR el de las actividades del atleta
--       (lo guarda quien abra primero la actividad, desde cualquiera de las dos
--       apps). Se inserta una vez (`on conflict do nothing`); borrar solo el
--       entrenador.
--     · `select, insert, delete` a `authenticated`; sin UPDATE; nada a `anon`.
--
-- PRUEBA: `lib/actividades/migracion-detalle.test.ts` la ejecuta de verdad
--   sobre Postgres en memoria (PGlite).
--
-- IDEMPOTENTE: `create ... if not exists`, `drop policy if exists`.
--
-- CÓMO REVERTIR
--   drop table if exists public.trainingpeaks_detalle;
--   drop table if exists public.actividad_clima;
--   (el detalle de TrainingPeaks vuelve a salir sin mapa ni parciales y el
--    clima se pide cada vez; nada más lee estas tablas.)
-- =============================================================================

begin;

-- ------------------------------------------------------------------ 1 · detalle
create table if not exists public.trainingpeaks_detalle (
  actividad_id text primary key
    references public.trainingpeaks_activities(id) on delete cascade,
  importacion_id uuid not null
    references public.tp_importaciones(id) on delete cascade,
  -- `DetalleReconstruido` (versión en `v`): {v, salida, traza, altitud, parciales, vueltas, largos, piscina_m}.
  detalle jsonb not null,
  created_at timestamptz not null default now(),

  constraint trainingpeaks_detalle_es_objeto
    check (jsonb_typeof(detalle) = 'object' and detalle ? 'v'),
  -- Un tope de sentido común: lo que pase de 256 KB no es el resumen de una sesión.
  constraint trainingpeaks_detalle_acotado
    check (pg_column_size(detalle) <= 262144)
);

create index if not exists trainingpeaks_detalle_importacion_idx
  on public.trainingpeaks_detalle (importacion_id);

alter table public.trainingpeaks_detalle enable row level security;

drop policy if exists trainingpeaks_detalle_coach_select on public.trainingpeaks_detalle;
create policy trainingpeaks_detalle_coach_select on public.trainingpeaks_detalle
  for select to authenticated
  using (exists (select 1 from public.trainingpeaks_activities t
                 where t.id = trainingpeaks_detalle.actividad_id
                   and public.fn_athlete_managed_by_coach(t.athlete_id)));

drop policy if exists trainingpeaks_detalle_coach_insert on public.trainingpeaks_detalle;
create policy trainingpeaks_detalle_coach_insert on public.trainingpeaks_detalle
  for insert to authenticated
  with check (
    exists (select 1 from public.trainingpeaks_activities t
            where t.id = trainingpeaks_detalle.actividad_id
              and public.fn_athlete_managed_by_coach(t.athlete_id))
    and importacion_id in (select i.id from public.tp_importaciones i
                           where i.coach_id = (select auth.uid()))
  );

drop policy if exists trainingpeaks_detalle_coach_delete on public.trainingpeaks_detalle;
create policy trainingpeaks_detalle_coach_delete on public.trainingpeaks_detalle
  for delete to authenticated
  using (exists (select 1 from public.trainingpeaks_activities t
                 where t.id = trainingpeaks_detalle.actividad_id
                   and public.fn_athlete_managed_by_coach(t.athlete_id)));

drop policy if exists trainingpeaks_detalle_athlete_select on public.trainingpeaks_detalle;
create policy trainingpeaks_detalle_athlete_select on public.trainingpeaks_detalle
  for select to authenticated
  using (exists (select 1 from public.trainingpeaks_activities t
                 where t.id = trainingpeaks_detalle.actividad_id
                   and public.fn_athlete_is_self(t.athlete_id)));

revoke all on public.trainingpeaks_detalle from anon, authenticated;
grant select, insert, delete on public.trainingpeaks_detalle to authenticated;

-- -------------------------------------------------------------------- 2 · clima
create table if not exists public.actividad_clima (
  -- `i…` (intervals.icu) o `tp-<uuid>` (TrainingPeaks): el id canónico de `lib/actividades/fusion.ts`.
  actividad_id text primary key,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  -- `ClimaDeActividad` de `lib/meteo/historico.ts` (versión en `v`).
  clima jsonb not null,
  created_at timestamptz not null default now(),

  constraint actividad_clima_id_valido
    check (actividad_id ~ '^(i[0-9]+|tp-[0-9a-f-]{36})$'),
  constraint actividad_clima_es_objeto
    check (jsonb_typeof(clima) = 'object' and clima ? 'v'),
  constraint actividad_clima_acotado
    check (pg_column_size(clima) <= 4096)
);

create index if not exists actividad_clima_athlete_idx
  on public.actividad_clima (athlete_id);

alter table public.actividad_clima enable row level security;

drop policy if exists actividad_clima_coach_select on public.actividad_clima;
create policy actividad_clima_coach_select on public.actividad_clima
  for select to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists actividad_clima_coach_insert on public.actividad_clima;
create policy actividad_clima_coach_insert on public.actividad_clima
  for insert to authenticated
  with check (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists actividad_clima_coach_delete on public.actividad_clima;
create policy actividad_clima_coach_delete on public.actividad_clima
  for delete to authenticated
  using (public.fn_athlete_managed_by_coach(athlete_id));

drop policy if exists actividad_clima_athlete_select on public.actividad_clima;
create policy actividad_clima_athlete_select on public.actividad_clima
  for select to authenticated
  using (public.fn_athlete_is_self(athlete_id));

drop policy if exists actividad_clima_athlete_insert on public.actividad_clima;
create policy actividad_clima_athlete_insert on public.actividad_clima
  for insert to authenticated
  with check (public.fn_athlete_is_self(athlete_id));

revoke all on public.actividad_clima from anon, authenticated;
grant select, insert, delete on public.actividad_clima to authenticated;

commit;
