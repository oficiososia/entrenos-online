-- =============================================================================
-- CORPUS HISTÓRICO · lo PLANIFICADO de TrainingPeaks y el resumen de temporada
-- (SIN APLICAR)
-- =============================================================================
--
-- ⚠ APLICAR CON F4 del importador (docs/specs/importador-tp-atletas/
--   propuesta.md §3.2, §3.6 y §3.8, migración 4) y DESPUÉS de 20261014130100
--   (`tp_importaciones`, a la que apunta `corpus_sesiones.importacion_id`).
--   Las aplica el dueño en el editor; el código de F4 tiene que tolerar que
--   falte (una tabla que no existe es un error dicho, nunca «no hay corpus»).
--
-- QUÉ (diseño: docs/specs/corpus-historico/propuesta.md §4 y §10)
--   Cuatro tablas `corpus_*`, SIN clave ajena a ninguna tabla del plan vivo
--   (periodizations, mesocycles, workout_assignments…): que el motor pise el
--   corpus deja de ser cuestión de disciplina y pasa a ser imposible (corpus
--   §4). La ÚNICA clave hacia lo vivo es la identidad (`corpus_identidad`).
--
--   · `corpus_perfiles`: un SEUDÓNIMO por atleta (`id`). Lo es del entrenador
--     que lo importó (`coach_id`): el corpus son SUS prescripciones.
--   · `corpus_identidad`: la ÚNICA unión seudónimo ↔ `athletes.id`. Un perfil,
--     un atleta, y un atleta, un perfil. Nada más en el corpus lleva el id del
--     atleta (la huella tampoco: ver `corpus_sesiones_huella_del_perfil`).
--   · `corpus_sesiones`: lo PLANIFICADO de cada fila del `workouts.csv`, por
--     perfil: las 6 columnas de TP (Title, WorkoutType, WorkoutDescription,
--     WorkoutDay, PlannedDuration, PlannedDistanceInMeters) + `huella` +
--     `importacion_id`. NADA ejecutado: ni comentarios, ni RPE, ni sensación,
--     ni duración hecha (regla validada en dos temporadas: lo ejecutado
--     produce fronteras falsas — corpus §10). La CHECK
--     `corpus_sesiones_es_planificada` es la misma frontera que
--     `filaDeCrudo` (lib/importacion-tp/filas.ts): una fila sin duración ni
--     distancia planificadas y sin descripción no es planificada (solo trae
--     el título, que puede ser lo que escribió el reloj al hacerla).
--   · `corpus_temporadas`: una por perfil y temporada. `desde`/`hasta` con el
--     corte del 1-jul (decisión B, §6: la 24/25 es 2024-07-01 → 2025-06-30),
--     el perfil ANÓNIMO de entonces (`perfil_entonces`), el `resumen` que
--     produce el modelo (cada afirmación cita sus semanas/sesiones), `modelo`,
--     `coste_usd`, `estado` del resumen y el VEREDICTO del entrenador encima
--     (corpus §10: sin él el corpus enseña qué hizo pero no qué funcionó).
--
-- EL CORTE DE TEMPORADA NO SE REPITE AQUÍ
--   El 1-jul vive en UN sitio: `CORTE_DE_TEMPORADA` de
--   lib/importacion-tp/temporada.ts («si un día el corte cambia, se cambia
--   aquí y en ningún otro sitio»). Por eso la CHECK de `desde`/`hasta` solo
--   exige un rango de como mucho un año, no el día 1 de julio: quien inserta
--   una temporada la calcula con `temporadaDe(dia)`.
--
-- EL OLVIDO (propuesta §3.2, §3.5 «Retirada»)
--   Un seudónimo sigue siendo dato personal: «olvidar a un atleta» tiene que
--   ser de verdad. Al borrarse su fila de `corpus_identidad` —a mano, o en
--   cascada al borrarse la ficha del atleta— el trigger
--   `corpus_identidad_olvido` borra el perfil, y con él (cascada) sus
--   sesiones y sus temporadas. El olvido no puede depender de quién borra:
--   el entrenador nuevo de un atleta que cambió de entrenador borra su ficha
--   sin ver el perfil (es del anterior). Medido en PGlite: en la cascada desde
--   `athletes` Postgres ya ejecuta la acción referencial como dueño de la
--   tabla, y el trigger hereda ese contexto (con SECURITY INVOKER el test pasa
--   igual). La función es SECURITY DEFINER de todos modos, para que el olvido
--   no dependa de ese detalle ni de las políticas de quien borre la identidad
--   a mano. No se puede llamar directamente (devuelve `trigger`).
--
-- DESHACER UNA IMPORTACIÓN
--   `corpus_sesiones.importacion_id` → `tp_importaciones` ON DELETE CASCADE,
--   como `trainingpeaks_activities`: deshacer borra POR SELLO. Las temporadas
--   NO llevan sello (una temporada puede salir de dos descargas): al deshacer,
--   la que se queda sin sesiones se borra y la que pierde parte vuelve a
--   `estado = 'pendiente'` (su resumen ya no describe lo que hay). Esa regla
--   es del código de F4, no de esta migración.
--
-- RLS: SOLO EL ENTRENADOR QUE LO IMPORTÓ (elegido entre las dos opciones)
--   · Se elige el patrón de `tp_importaciones` (`coach_id = auth.uid()` en
--     `corpus_perfiles`) y las otras tres heredan por su perfil
--     (`perfil_id in (select id … where coach_id = auth.uid())`: subconsulta
--     sin correlación, se evalúa UNA vez por consulta, no por fila).
--   · NO `fn_athlete_managed_by_coach` vía la identidad, por dos razones:
--     (1) haría que CADA lectura del corpus pasara por la identidad, cuando el
--     diseño es justo el contrario (la identidad aislada; el corpus se lee
--     como precedente anónimo); (2) si un atleta cambia de entrenador, el
--     corpus le seguiría y el entrenador nuevo leería las prescripciones del
--     anterior. El corpus es de quien lo escribió.
--   · `fn_athlete_managed_by_coach` SÍ se usa en un sitio: al CREAR la
--     identidad, que solo puede apuntar a un atleta tuyo.
--   · Al insertar una sesión, su `importacion_id` tiene que ser una
--     importación tuya (una FK no mira la RLS: sin esto, un sello ajeno
--     haría que el deshacer de otro borrase tus filas).
--   · La app del atleta NO lee nada de esto: ninguna política para él
--     (`fn_athlete_is_self` no aparece). El corpus es solo del entrenador
--     (§3.6.3).
--
-- PERMISOS
--   Supabase da todo a anon y authenticated en las tablas nuevas de `public`:
--   se quita y se concede solo lo que el producto hace. Nada a `anon`.
--   · perfiles, identidad, sesiones: `select, insert, delete` (no se editan:
--     se importan, se deshacen o se olvidan; un perfil no cambia de dueño ni
--     una identidad de atleta).
--   · temporadas: `select, insert, delete` + UPDATE solo de lo que cambia
--     después de crearla (perfil de entonces, resumen y su estado, veredicto).
--     `perfil_id`, `desde` y `hasta` no se editan: crear una temporada que ya
--     existe es `insert … on conflict (perfil_id, desde) do nothing`
--     (`upsert` con `ignoreDuplicates: true`); un `upsert` que actualice
--     pediría UPDATE de `perfil_id` y se negaría (42501).
--
-- PRUEBA (15-oct-2026, solo lecturas en producción, PostgreSQL 17.6):
--   · `to_regclass` de las 4 tablas `corpus_*` → null (no existían);
--     `public.tp_importaciones`, `public.athletes` → existen (las FK valen).
--   · `public.fn_athlete_managed_by_coach(p_athlete_id uuid)`: existe, STABLE
--     SECURITY DEFINER, `search_path=public`.
--   · Esquema `private`: existe (sus funciones de trigger son SECURITY
--     DEFINER con `search_path=public, pg_catalog`, el mismo patrón de aquí);
--     `authenticated` no tiene USAGE sobre él (no hace falta para disparar).
--   · `pg_catalog.starts_with(text, text)`: existe e IMMUTABLE.
--   · `ai_usage.cost_usd` es `numeric(10,6)`: `coste_usd` usa el mismo tipo.
--   · Ejecutada de verdad sobre Postgres en memoria (PGlite):
--     lib/corpus/migracion-corpus.test.ts (RLS, olvido, sello, CHECKs,
--     idempotencia).
--
-- IDEMPOTENTE: `if not exists`, `create or replace`, `drop … if exists`.
--
-- CÓMO REVERTIR (borra el corpus entero; las tablas vivas no se tocan):
--   drop trigger if exists corpus_identidad_olvido on public.corpus_identidad;
--   drop table if exists public.corpus_temporadas, public.corpus_sesiones,
--     public.corpus_identidad, public.corpus_perfiles;
--   drop function if exists private.corpus_olvidar_perfil();
-- =============================================================================

begin;

create schema if not exists private;

-- 1. El seudónimo -------------------------------------------------------------
create table if not exists public.corpus_perfiles (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.corpus_perfiles is
  'Corpus histórico: un SEUDÓNIMO por atleta, del entrenador que importó su histórico. La única unión con el atleta real es corpus_identidad. Ver docs/specs/importador-tp-atletas/propuesta.md §3.2.';

create index if not exists corpus_perfiles_coach_idx
  on public.corpus_perfiles (coach_id);

-- 2. La identidad: la ÚNICA unión con lo vivo ----------------------------------
create table if not exists public.corpus_identidad (
  perfil_id uuid primary key references public.corpus_perfiles(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint corpus_identidad_un_perfil_por_atleta unique (athlete_id)
);

comment on table public.corpus_identidad is
  'La ÚNICA unión seudónimo (corpus_perfiles) ↔ athletes.id: un perfil por atleta y un atleta por perfil. Al borrarse (o al borrarse la ficha) el trigger corpus_identidad_olvido borra el perfil y todo lo suyo.';

-- 3. Lo planificado -------------------------------------------------------------
create table if not exists public.corpus_sesiones (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.corpus_perfiles(id) on delete cascade,
  importacion_id uuid not null references public.tp_importaciones(id) on delete cascade,
  -- construirHuella(perfil_id, fila, orden) de lib/importacion-tp/huella.ts:
  -- el MISMO formato que la de trainingpeaks_activities, con el SEUDÓNIMO
  -- donde aquella lleva el id del atleta.
  huella text not null,
  -- Las 6 columnas de TrainingPeaks, tal cual.
  workout_day date not null,               -- WorkoutDay
  tipo text not null,                      -- WorkoutType (Bike, Run, Swim, Strength, Brick…)
  titulo text not null default '',         -- Title
  descripcion text not null default '',    -- WorkoutDescription (sin tocar: saltos de línea incluidos)
  duracion_planificada_h numeric,          -- PlannedDuration (horas decimales; null si no la trae)
  distancia_planificada_m numeric,         -- PlannedDistanceInMeters
  created_at timestamptz not null default now(),

  constraint corpus_sesiones_huella_unica unique (perfil_id, huella),
  -- La huella empieza por el seudónimo: el id del atleta no entra en el corpus.
  constraint corpus_sesiones_huella_del_perfil
    check (starts_with(huella, perfil_id::text || '|')),
  constraint corpus_sesiones_duracion_positiva
    check (duracion_planificada_h is null or duracion_planificada_h > 0),
  constraint corpus_sesiones_distancia_positiva
    check (distancia_planificada_m is null or distancia_planificada_m > 0),
  -- La frontera de filaDeCrudo (lib/importacion-tp/filas.ts): sin duración ni
  -- distancia planificadas y sin descripción, la fila NO es planificada.
  constraint corpus_sesiones_es_planificada
    check (duracion_planificada_h is not null
           or distancia_planificada_m is not null
           or descripcion ~ '[^[:space:]]')
);

comment on table public.corpus_sesiones is
  'Corpus histórico: lo PLANIFICADO de cada fila del workouts.csv de TrainingPeaks (6 columnas), por seudónimo. Nada ejecutado (ni comentarios, ni RPE, ni duración hecha). Se borra por sello (importacion_id) al deshacer la importación.';
comment on column public.corpus_sesiones.huella is
  'construirHuella(perfil_id, fila, orden) (lib/importacion-tp/huella.ts): (seudónimo, día, tipo, título normalizado, orden). Empieza por el perfil_id (CHECK): nunca por el id del atleta.';

-- (perfil_id, huella) ya tiene su índice único; estos son los de lectura y deshacer.
create index if not exists corpus_sesiones_perfil_dia_idx
  on public.corpus_sesiones (perfil_id, workout_day);
create index if not exists corpus_sesiones_importacion_idx
  on public.corpus_sesiones (importacion_id);

-- 4. La temporada, su resumen y el veredicto del entrenador ---------------------
create table if not exists public.corpus_temporadas (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.corpus_perfiles(id) on delete cascade,
  -- temporadaDe(dia) de lib/importacion-tp/temporada.ts (corte del 1-jul).
  desde date not null,
  hasta date not null,
  -- El perfil ANÓNIMO de entonces: niveles, horas, días, limitador, distancia
  -- objetivo… los que haya. Sin nombre, email, grupo ni nada fisiológico.
  perfil_entonces jsonb not null default '{}'::jsonb,
  -- Lo que produce el modelo; cada afirmación cita sus semanas/sesiones.
  resumen jsonb,
  estado text not null default 'pendiente',
  modelo text,
  -- De la ÚLTIMA generación; el gasto por tarea vive en ai_usage.
  coste_usd numeric(10,6),
  error_mensaje text,
  generado_at timestamptz,
  -- El veredicto del entrenador SOBRE el resumen que leyó.
  veredicto text not null default 'pendiente',
  veredicto_texto text,
  veredicto_at timestamptz,
  created_at timestamptz not null default now(),

  constraint corpus_temporadas_una_por_inicio unique (perfil_id, desde),
  constraint corpus_temporadas_rango
    check (hasta >= desde and hasta - desde <= 365),
  constraint corpus_temporadas_perfil_es_objeto
    check (jsonb_typeof(perfil_entonces) = 'object'),
  constraint corpus_temporadas_resumen_es_objeto
    check (resumen is null or jsonb_typeof(resumen) = 'object'),
  constraint corpus_temporadas_estado
    check (estado in ('pendiente', 'generado', 'error')),
  -- «Generado» es un resumen de verdad: no vacío, con su modelo y su fecha
  -- (dos llamadas ya se comieron el 81 % del gasto devolviendo cero caracteres).
  constraint corpus_temporadas_generado_completo
    check (estado <> 'generado'
           or (resumen is not null and resumen <> '{}'::jsonb
               and modelo is not null and generado_at is not null)),
  constraint corpus_temporadas_coste
    check (coste_usd is null or coste_usd >= 0),
  constraint corpus_temporadas_veredicto
    check (veredicto in ('pendiente', 'confirmado', 'corregido')),
  -- El veredicto va encima de UN resumen: sin resumen generado no hay
  -- veredicto, y regenerar exige devolverlo a «pendiente» antes.
  constraint corpus_temporadas_veredicto_sobre_resumen
    check (veredicto = 'pendiente' or estado = 'generado'),
  constraint corpus_temporadas_veredicto_fechado
    check ((veredicto = 'pendiente') = (veredicto_at is null)),
  constraint corpus_temporadas_correccion_con_texto
    check (veredicto <> 'corregido' or coalesce(veredicto_texto, '') ~ '[^[:space:]]')
);

comment on table public.corpus_temporadas is
  'Corpus histórico: una temporada (corte del 1-jul) de un seudónimo, con el perfil anónimo de entonces, el RESUMEN que produce el modelo (cada afirmación cita sus semanas/sesiones) y el VEREDICTO del entrenador encima. Sin sello: al deshacer, el código borra la que se queda sin sesiones y devuelve a pendiente la que pierde parte.';
comment on column public.corpus_temporadas.perfil_entonces is
  'El perfil ANÓNIMO del atleta en esa temporada (niveles, horas, días, limitador, distancia objetivo…). Sin nombre, email, grupo ni fisiología: es lo que ven los precedentes de otros atletas (§3.6).';
comment on column public.corpus_temporadas.resumen is
  'La idea de la temporada según el modelo. Procedencia obligatoria: cada afirmación cita sus semanas (lunes AAAA-MM-DD) y/o sesiones (corpus_sesiones.id). Null hasta que se genera.';
comment on column public.corpus_temporadas.veredicto is
  'pendiente · confirmado · corregido (con veredicto_texto). Solo sobre un resumen generado; regenerar exige volver a pendiente.';

-- (perfil_id, desde) ya tiene su índice único: sirve a «las temporadas de un perfil».

-- 5. El olvido -------------------------------------------------------------------
create or replace function private.corpus_olvidar_perfil()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  -- Borrar el perfil se lleva sus sesiones y temporadas (cascada). Si lo que
  -- borró la identidad fue el propio perfil (cascada), ya no está: 0 filas.
  delete from public.corpus_perfiles where id = old.perfil_id;
  return old;
end;
$$;

revoke all on function private.corpus_olvidar_perfil() from public, anon, authenticated;

drop trigger if exists corpus_identidad_olvido on public.corpus_identidad;
create trigger corpus_identidad_olvido
  after delete on public.corpus_identidad
  for each row execute function private.corpus_olvidar_perfil();

-- 6. RLS: solo el entrenador que lo importó -------------------------------------
alter table public.corpus_perfiles enable row level security;
alter table public.corpus_identidad enable row level security;
alter table public.corpus_sesiones enable row level security;
alter table public.corpus_temporadas enable row level security;

drop policy if exists corpus_perfiles_owner on public.corpus_perfiles;
create policy corpus_perfiles_owner on public.corpus_perfiles
  for all to authenticated
  using (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

drop policy if exists corpus_identidad_owner_select on public.corpus_identidad;
create policy corpus_identidad_owner_select on public.corpus_identidad
  for select to authenticated
  using (perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid())));

drop policy if exists corpus_identidad_owner_insert on public.corpus_identidad;
create policy corpus_identidad_owner_insert on public.corpus_identidad
  for insert to authenticated
  with check (
    perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid()))
    and public.fn_athlete_managed_by_coach(athlete_id)
  );

drop policy if exists corpus_identidad_owner_delete on public.corpus_identidad;
create policy corpus_identidad_owner_delete on public.corpus_identidad
  for delete to authenticated
  using (perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid())));

drop policy if exists corpus_sesiones_owner_select on public.corpus_sesiones;
create policy corpus_sesiones_owner_select on public.corpus_sesiones
  for select to authenticated
  using (perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid())));

drop policy if exists corpus_sesiones_owner_insert on public.corpus_sesiones;
create policy corpus_sesiones_owner_insert on public.corpus_sesiones
  for insert to authenticated
  with check (
    perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid()))
    and importacion_id in (select i.id from public.tp_importaciones i where i.coach_id = (select auth.uid()))
  );

drop policy if exists corpus_sesiones_owner_delete on public.corpus_sesiones;
create policy corpus_sesiones_owner_delete on public.corpus_sesiones
  for delete to authenticated
  using (perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid())));

drop policy if exists corpus_temporadas_owner on public.corpus_temporadas;
create policy corpus_temporadas_owner on public.corpus_temporadas
  for all to authenticated
  using (perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid())))
  with check (perfil_id in (select p.id from public.corpus_perfiles p where p.coach_id = (select auth.uid())));

-- 7. Permisos de tabla ----------------------------------------------------------
revoke all on table public.corpus_perfiles from anon, authenticated;
revoke all on table public.corpus_identidad from anon, authenticated;
revoke all on table public.corpus_sesiones from anon, authenticated;
revoke all on table public.corpus_temporadas from anon, authenticated;

grant select, insert, delete on table public.corpus_perfiles to authenticated;
grant select, insert, delete on table public.corpus_identidad to authenticated;
grant select, insert, delete on table public.corpus_sesiones to authenticated;
grant select, insert, delete on table public.corpus_temporadas to authenticated;
grant update (
  perfil_entonces, resumen, estado, modelo, coste_usd, error_mensaje, generado_at,
  veredicto, veredicto_texto, veredicto_at
) on table public.corpus_temporadas to authenticated;

commit;
