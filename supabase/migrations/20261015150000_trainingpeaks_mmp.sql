-- =============================================================================
-- Importador de TrainingPeaks · F5: la potencia de los ficheros del reloj (SIN APLICAR)
-- =============================================================================
--
-- ⚠ SIN APLICAR. La aplica el dueño en el editor SQL de Supabase. Va DESPUÉS de
--   20261014140000 (`trainingpeaks_activities`) y 20261014130100
--   (`tp_importaciones`), a las que apuntan sus claves foráneas (las dos ya
--   están en producción).
--
--   Sin ella, el código nuevo:
--     · la curva de potencia (`fetchAthleteMmp`) la trata como «no hay ninguna
--       MMP guardada» y pinta la curva de siempre (sin la tabla no puede haber
--       nada guardado: no es un fallo tragado);
--     · deshacer una importación tampoco la echa de menos (por lo mismo);
--     · el IMPORTADOR, si se le dan ficheros de entreno, dice el error por el
--       camino normal (registro + mensaje) y no deja guardar: nunca «no hay
--       datos».
--
-- QUÉ
--   `public.trainingpeaks_mmp`: la potencia máxima por duración (MMP) de una
--   sesión importada de TrainingPeaks, calculada EN EL NAVEGADOR del entrenador
--   de la serie de vatios de su fichero .FIT (`lib/importacion-tp/
--   fichero-de-entreno.ts`). Solo lo agregado: `{"5": 812, "60": 455, …}`
--   (segundos → vatios, las duraciones de `STANDARD_WINDOWS_S`; la forma la
--   fija `lib/strava/mmp-guardada.ts`). La serie entera NUNCA llega a la base:
--   12 meses de ficheros son cientos de MB. La lee la curva de potencia de
--   «Análisis y carga» para las salidas que no traen streams.
--
-- POR QUÉ UNA TABLA APARTE Y NO UNA COLUMNA EN `trainingpeaks_activities`
--   1. El SELLO. El fichero de una sesión puede llegar en OTRA importación que
--      su fila del CSV (hoy el CSV, mañana el ZIP de ficheros). Deshacer borra
--      por sello: con una columna, deshacer la importación de los ficheros no
--      sabría qué MMP puso ella (el sello de la fila es el del CSV). Aquí la MMP
--      lleva SU `importacion_id` (en cascada, como todo lo que escribe el
--      importador) y deshacer la borra por él.
--   2. Sin UPDATE. Lo ya importado no se pisa: el importador solo INSERTA (un
--      23505 es «ya estaba») y deshacer solo BORRA. Con una columna haría falta
--      un permiso de UPDATE para el entrenador en `trainingpeaks_activities`,
--      que hoy solo concede `(tss, if_factor)`.
--   3. `lib/actividades/` (ESPEJO en las dos apps) no cambia: la curva la lee
--      aparte, por el id `tp-…` de la sesión.
--   Al borrarse la sesión (deshacer su importación, borrar la ficha), su MMP se
--   va con ella (cascada).
--
-- RLS Y PERMISOS (mismo patrón que `trainingpeaks_activities`)
--   · Entrenador: lo de sus atletas (`fn_athlete_managed_by_coach` sobre el
--     atleta de la sesión). Al insertar, además, el sello tiene que ser una
--     importación SUYA (patrón de `corpus_sesiones`).
--   · Atleta (`fn_athlete_is_self`): leer lo suyo (transparencia, §3.5 de la
--     propuesta: su histórico importado es suyo). No escribe.
--   · Permisos de tabla: `select, insert, delete` a `authenticated`; nada de
--     UPDATE; nada a `anon`.
--
-- PRUEBA: `lib/importacion-tp/migracion-mmp.test.ts` la ejecuta de verdad sobre
--   Postgres en memoria (PGlite) detrás de 20261014140000: RLS (entrenador,
--   otro entrenador, atleta, anon), sello ajeno, CHECK de la forma, cascadas,
--   sin UPDATE e idempotencia.
--
-- IDEMPOTENTE: `create ... if not exists`, `drop policy if exists`.
--
-- CÓMO REVERTIR
--   drop table if exists public.trainingpeaks_mmp;
--   (la curva vuelve a contar las salidas de TrainingPeaks como «sin potencia»;
--    nada más lee esta tabla.)
-- =============================================================================

begin;

create table if not exists public.trainingpeaks_mmp (
  -- La sesión importada a la que pertenece: una MMP por sesión.
  actividad_id text primary key
    references public.trainingpeaks_activities(id) on delete cascade,
  -- El sello de la importación que la guardó (puede no ser el de la sesión).
  importacion_id uuid not null
    references public.tp_importaciones(id) on delete cascade,
  -- Segundos → vatios, solo las duraciones con dato: {"5": 812, "1200": 281}.
  mmp jsonb not null,
  created_at timestamptz not null default now(),

  constraint trainingpeaks_mmp_es_objeto
    check (jsonb_typeof(mmp) = 'object' and mmp <> '{}'::jsonb),
  constraint trainingpeaks_mmp_claves_son_segundos
    check (not jsonb_path_exists(mmp, '$.keyvalue() ? (!(@.key like_regex "^[1-9][0-9]{0,5}$"))')),
  constraint trainingpeaks_mmp_vatios_positivos
    check (not jsonb_path_exists(mmp, '$.* ? (@.type() != "number" || @ <= 0)'))
);

comment on table public.trainingpeaks_mmp is
  'La potencia máxima por duración (MMP) de una sesión importada de TrainingPeaks, calculada en el navegador de la serie de vatios de su fichero .FIT. Solo lo agregado, nunca la serie. Sello propio (importacion_id): deshacer la importación que la guardó la borra. La lee la curva de potencia.';
comment on column public.trainingpeaks_mmp.mmp is
  'Duración en segundos (clave) → vatios (entero), solo las que tienen dato. Forma: lib/strava/mmp-guardada.ts.';
comment on column public.trainingpeaks_mmp.importacion_id is
  'La importación que la guardó, que puede ser otra que la de la sesión (el ZIP de ficheros llega después que el CSV).';

-- La clave primaria ya indexa `actividad_id`. Deshacer borra por sello:
create index if not exists trainingpeaks_mmp_importacion_idx
  on public.trainingpeaks_mmp (importacion_id);

-- RLS --------------------------------------------------------------------------
alter table public.trainingpeaks_mmp enable row level security;

drop policy if exists trainingpeaks_mmp_coach_all on public.trainingpeaks_mmp;
create policy trainingpeaks_mmp_coach_all
  on public.trainingpeaks_mmp
  for all
  to authenticated
  using (
    exists (
      select 1 from public.trainingpeaks_activities t
      where t.id = actividad_id and public.fn_athlete_managed_by_coach(t.athlete_id)
    )
  )
  with check (
    exists (
      select 1 from public.trainingpeaks_activities t
      where t.id = actividad_id and public.fn_athlete_managed_by_coach(t.athlete_id)
    )
    and importacion_id in (
      select i.id from public.tp_importaciones i where i.coach_id = (select auth.uid())
    )
  );

drop policy if exists trainingpeaks_mmp_athlete_select on public.trainingpeaks_mmp;
create policy trainingpeaks_mmp_athlete_select
  on public.trainingpeaks_mmp
  for select
  to authenticated
  using (
    exists (
      select 1 from public.trainingpeaks_activities t
      where t.id = actividad_id and public.fn_athlete_is_self(t.athlete_id)
    )
  );

-- Permisos de tabla ------------------------------------------------------------
-- Supabase da todo a anon y authenticated por defecto en las tablas nuevas de
-- `public`: se quita y se concede solo lo que el producto hace (insertar,
-- leer, borrar por sello). Nada se edita.
revoke all on table public.trainingpeaks_mmp from anon, authenticated;
grant select, insert, delete on table public.trainingpeaks_mmp to authenticated;

commit;
