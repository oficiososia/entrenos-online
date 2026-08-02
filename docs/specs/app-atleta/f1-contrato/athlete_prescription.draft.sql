-- ============================================================================
-- BORRADOR F1 — NO APLICAR sin revisión + verificación contra BD viva
-- ============================================================================
-- Contrato de lectura único para la app del atleta (entrenos-atleta).
-- El atleta es un LECTOR PURO: esta vista/RPC le entrega el entreno YA RESUELTO
-- y él deja de recalcular (adiós a computePlannedTotals en el path de lectura).
--
-- ESPEJA el hogar canónico TS: lib/workouts/effective-segments.ts
--   (merge de segmentos por precedencia de warmup/cooldown) y
--   lib/workouts/assignment-segments.ts (el puente que hoy usa el render/export).
-- Atada con un TEST DE PARIDAD en el repo coach (ver parity-test-plan.md) para
-- que la vista NO pueda derivar del TS sin que salte rojo.
--
-- ⚠️  ESTE FICHERO NO ES UNA MIGRACIÓN APLICABLE. Es un borrador para revisar.
--     Antes de convertirlo en migración hay que:
--       1. Autenticar el MCP de Supabase / usar el CLI (esta sesión no puede).
--       2. Verificar en vivo cada nombre de columna y la forma de session_segments
--          (ver "RIESGOS — verificar en vivo" al final).
--       3. Decidir el modelo de exposición (VIEW security_invoker vs RPC definer)
--          y CERRAR el gap de RLS de las sesiones referenciadas por override/default.
--       4. Regenerar database.types.ts del atleta y reescribir fetchMyAssignments.
--
-- Nombres verificados contra lib/database.types.ts (schema real generado):
--   workout_assignments  → database.types.ts:2088-2107
--   workout_blocks       → database.types.ts:2190-2212
--   workouts             → database.types.ts:2592-2603
--   workout_sessions     → database.types.ts:2423-2433
--   session_segments     → database.types.ts:1710-1719
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 0. Precedencia canónica de warmup / cooldown (el corazón del contrato)
-- ----------------------------------------------------------------------------
-- Hay DOS encodings de precedencia en el repo coach, y NO son idénticos:
--
--   (A) lib/library/warmup-cooldown-resolver.ts:33-34
--         warmupId = override ?? blockDefault ?? null   (override > block > none)
--       → resuelve QUÉ SESIÓN-PIEZA es el calentamiento. HOY solo lo consume el
--         picker de la biblioteca y sus tests (grep: 0 usos en render/export).
--
--   (B) lib/workouts/effective-segments.ts:65-97  (el que de verdad se pinta)
--       vía lib/workouts/assignment-segments.ts:50-60:
--         base            = session.segments                (sesión asignada)
--         overrideWarmup  = override_warmup_session.segments | null
--         overrideCooldown= override_cooldown_session.segments | null
--       El override SUSTITUYE los segmentos segment_kind='warmup'/'cooldown' del
--       base; sin override, se conservan los del base. El "medio" (main/
--       transition/free) sale siempre del base. Position se RENUMERA 0..n-1.
--       ‼️  effective-segments.ts NUNCA recibe el block-default: assignment-segments.ts
--          solo pasa las piezas de override. El block-default (workout_blocks.
--          default_warmup/cooldown_session_id) se muestra en el picker del coach
--          (assignment-detail-sheet.tsx:289-290) pero NO se inyecta en el stream
--          renderizado hoy.
--
-- DECISIÓN DEL BORRADOR (a ratificar por el humano):
--   Para PARIDAD ESTRICTA con lo que el atleta debe ver, la vista espeja (B):
--   substituye por override, y si no hay override conserva el warmup/cooldown
--   propio de la sesión. El block-default se expone como COLUMNA INFORMATIVA
--   (effective_warmup_session_id / _source) PERO, por defecto, NO se inyecta en
--   los segmentos — para no divergir del TS. Si el humano decide que el atleta
--   SÍ deba recibir el block-default como warmup real, hay que cambiar ANTES
--   effective-segments.ts/assignment-segments.ts y su test, y esta vista detrás.
--   (Ver RIESGO #1.)


-- ----------------------------------------------------------------------------
-- 1. Helper: segmentos EFECTIVOS de una asignación (espeja effectiveSegments)
-- ----------------------------------------------------------------------------
-- Devuelve una fila por segmento efectivo, ya ordenado y con position 0..n-1.
-- Función SQL pura sobre ids (sin auth): el filtrado por atleta lo hace la
-- vista/RPC de arriba. Marcada STABLE. SECURITY INVOKER a propósito (que la RLS
-- de session_segments aplique — ver RLS más abajo).
--
-- NOTA: aquí NO recalculamos duración/volumen/tss por segmento. El atleta pinta
-- lo que trae cada segmento (duration_seconds / volume_meters / custom_description)
-- tal cual, igual que SessionSegmentSummary (queries.ts:64-73).

create or replace function public.athlete_effective_segments(
  p_session_id            uuid,          -- workout_assignments.session_id
  p_override_warmup_id    uuid,          -- workout_assignments.override_warmup_session_id
  p_override_cooldown_id  uuid           -- workout_assignments.override_cooldown_session_id
)
returns table (
  position          int,
  segment_kind      text,
  workout_id        int,
  custom_description text,
  duration_seconds  int,
  volume_meters     int,
  notes             text
)
language sql
stable
as $$
  with
  -- base: segmentos de la sesión asignada (o vacío si la asignación es un
  -- workout suelto / descripción libre — mismo criterio que
  -- assignmentEffectiveSegments que devuelve [] sin session).
  base as (
    select ss.position, ss.segment_kind, ss.workout_id,
           ss.custom_description, ss.duration_seconds, ss.volume_meters, ss.notes
    from public.session_segments ss
    where p_session_id is not null and ss.session_id = p_session_id
  ),
  -- override warmup: segmentos de la pieza de override, re-etiquetados 'warmup'.
  -- NULL de p_override_warmup_id → CTE vacío → se conserva el warmup del base.
  ov_warmup as (
    select ss.position, 'warmup'::text as segment_kind, ss.workout_id,
           ss.custom_description, ss.duration_seconds, ss.volume_meters, ss.notes
    from public.session_segments ss
    where p_override_warmup_id is not null and ss.session_id = p_override_warmup_id
  ),
  ov_cooldown as (
    select ss.position, 'cooldown'::text as segment_kind, ss.workout_id,
           ss.custom_description, ss.duration_seconds, ss.volume_meters, ss.notes
    from public.session_segments ss
    where p_override_cooldown_id is not null and ss.session_id = p_override_cooldown_id
  ),
  -- warmup efectivo: override si lo hay, si no el warmup-kind del base.
  eff_warmup as (
    select * from ov_warmup
    union all
    select b.position, b.segment_kind, b.workout_id, b.custom_description,
           b.duration_seconds, b.volume_meters, b.notes
    from base b
    where b.segment_kind = 'warmup'
      and not exists (select 1 from ov_warmup)          -- solo si NO hay override
  ),
  eff_cooldown as (
    select * from ov_cooldown
    union all
    select b.position, b.segment_kind, b.workout_id, b.custom_description,
           b.duration_seconds, b.volume_meters, b.notes
    from base b
    where b.segment_kind = 'cooldown'
      and not exists (select 1 from ov_cooldown)
  ),
  -- medio: todo lo que no es warmup/cooldown, siempre del base.
  middle as (
    select b.position, b.segment_kind, b.workout_id, b.custom_description,
           b.duration_seconds, b.volume_meters, b.notes
    from base b
    where b.segment_kind not in ('warmup','cooldown')
  ),
  -- orden global warmup → middle → cooldown, conservando position original como
  -- desempate DENTRO de cada bloque (igual que effective-segments.ts, que ordena
  -- el base por position antes de partir).
  merged as (
    select 0 as grp, position as inner_pos, segment_kind, workout_id,
           custom_description, duration_seconds, volume_meters, notes from eff_warmup
    union all
    select 1 as grp, position as inner_pos, segment_kind, workout_id,
           custom_description, duration_seconds, volume_meters, notes from middle
    union all
    select 2 as grp, position as inner_pos, segment_kind, workout_id,
           custom_description, duration_seconds, volume_meters, notes from eff_cooldown
  )
  select
    (row_number() over (order by grp, inner_pos) - 1)::int as position,  -- 0..n-1
    segment_kind, workout_id, custom_description, duration_seconds, volume_meters, notes
  from merged
  order by grp, inner_pos;
$$;

comment on function public.athlete_effective_segments(uuid, uuid, uuid) is
  'BORRADOR F1. Espeja lib/workouts/effective-segments.ts: warmup/cooldown '
  'sustituidos por override, medio del base, position renumerada 0..n-1. '
  'NO inyecta block-default (igual que assignment-segments.ts hoy).';


-- ----------------------------------------------------------------------------
-- 2. La superficie del contrato: athlete_prescription
-- ----------------------------------------------------------------------------
-- Opción elegida en el borrador: RPC (function que devuelve tabla) en vez de
-- VIEW, por dos razones:
--   (a) Necesita el rango de fechas del calendario del atleta como argumento sin
--       exponer una vista sin filtrar (menos superficie).
--   (b) Encapsula el helper de segmentos como json anidado, para que el atleta
--       lea UNA fila por asignación con sus segmentos ya resueltos (evita el
--       segundo round-trip que hoy hace fetchPeriodizationById en el coach).
--
-- La alternativa VIEW security_invoker está esbozada en el bloque comentado de
-- más abajo (§2-bis) por si el humano prefiere una vista plana + join en el
-- cliente. Ambas resuelven lo mismo; la RPC es más honesta con el filtro de
-- fechas y con RLS.
--
-- ⚠️  FILTRADO POR ATLETA: workout_assignments NO tiene columna athlete_id ni
--     user_id (verificado database.types.ts:2088-2107). El vínculo es
--       wa.microcycle_id → microcycles.mesocycle_id → mesocycles.periodization_id
--       → periodizations.athlete_id → athletes.user_id = auth.uid()
--     (misma cadena que fn_session_visible_to_athlete,
--      migración 20260629110000_...:10-18). Por eso el WHERE cierra por auth.uid().

create or replace function public.athlete_prescription(
  p_from date default null,
  p_to   date default null
)
returns table (
  assignment_id       uuid,
  scheduled_date      date,
  scheduled_time      time,
  status              text,
  -- Carga YA PERSISTIDA — NUNCA se recalcula. COALESCE solo para exponer null
  -- explícito (el atleta pinta "—" cuando es null, nunca 0 — decisión F1).
  planned_duration_s  int,
  planned_tss         numeric,
  custom_description  text,      -- contenido para FUERZA (sin workout/estructura)
  generated_status    text,
  -- Identidad del entreno
  discipline_code     text,
  discipline_name     text,
  -- Metadatos del bloque de catálogo (título/objetivo/zona) — para que el atleta
  -- deje de titular por la disciplina. Solo aplican al path workout_id.
  block_name          text,
  block_objective     text,     -- objectives.name vía workout_blocks.objective_id
  block_zone_code     text,     -- zones.code   vía workout_blocks.zone_id
  -- El entreno "suelto": estructura del workout asignado (natación en metros, etc.)
  workout_description text,
  workout_structure   jsonb,
  -- Warmup/cooldown resueltos (informativo; los SEGMENTOS ya van en effective_segments)
  effective_warmup_session_id   uuid,
  effective_warmup_source       text,   -- 'override' | 'block_default' | 'none'
  effective_cooldown_session_id uuid,
  effective_cooldown_source     text,
  -- Segmentos EFECTIVOS ya resueltos (warmup/main/cooldown mezclados por precedencia)
  effective_segments  jsonb
)
language sql
stable
security invoker         -- que apliquen las RLS del atleta; ver §3
set search_path = public
as $$
  select
    wa.id,
    wa.scheduled_date,
    wa.scheduled_time,
    wa.status,
    wa.planned_duration_s,                         -- NO recalcular
    wa.planned_tss,                                -- NO recalcular
    wa.custom_description,
    wa.generated_status,
    -- disciplina: del bloque del workout, o de la sesión asignada (fallback),
    -- espejando entrenos-atleta/lib/athlete/queries.ts:277-279.
    coalesce(disc_w.code, disc_s.code)             as discipline_code,
    coalesce(disc_w.name, disc_s.name)             as discipline_name,
    wb.name                                        as block_name,
    obj.name                                       as block_objective,
    zon.code                                       as block_zone_code,
    w.description                                  as workout_description,
    w.structure                                    as workout_structure,
    -- precedencia override > block_default > none (resolver.ts:33-48). Informativo.
    coalesce(wa.override_warmup_session_id, wb.default_warmup_session_id)   as effective_warmup_session_id,
    case when wa.override_warmup_session_id is not null then 'override'
         when wb.default_warmup_session_id  is not null then 'block_default'
         else 'none' end                           as effective_warmup_source,
    coalesce(wa.override_cooldown_session_id, wb.default_cooldown_session_id) as effective_cooldown_session_id,
    case when wa.override_cooldown_session_id is not null then 'override'
         when wb.default_cooldown_session_id  is not null then 'block_default'
         else 'none' end                           as effective_cooldown_source,
    -- Segmentos efectivos (espeja effective-segments.ts). Solo override en la
    -- substitución — NO block-default — para PARIDAD con assignment-segments.ts.
    coalesce(
      (
        select jsonb_agg(
                 jsonb_build_object(
                   'position',          es.position,
                   'segment_kind',      es.segment_kind,
                   'workout_id',        es.workout_id,
                   'custom_description',es.custom_description,
                   'duration_seconds',  es.duration_seconds,
                   'volume_meters',     es.volume_meters,
                   'notes',             es.notes
                 ) order by es.position
               )
        from public.athlete_effective_segments(
               wa.session_id,
               wa.override_warmup_session_id,
               wa.override_cooldown_session_id
             ) es
      ),
      '[]'::jsonb
    ) as effective_segments
  from public.workout_assignments wa
    join public.microcycles   mc  on mc.id = wa.microcycle_id
    join public.mesocycles    m   on m.id  = mc.mesocycle_id
    join public.periodizations p  on p.id  = m.periodization_id
    join public.athletes       a  on a.id  = p.athlete_id
    -- path workout_id → block → disciplina/objetivo/zona
    left join public.workouts        w      on w.id   = wa.workout_id
    left join public.workout_blocks  wb     on wb.id  = w.block_id
    left join public.disciplines     disc_w on disc_w.id = wb.discipline_id
    left join public.objectives      obj    on obj.id  = wb.objective_id
    left join public.zones           zon    on zon.id  = wb.zone_id
    -- path session_id → disciplina de la sesión (fallback de disciplina)
    left join public.workout_sessions sess   on sess.id = wa.session_id
    left join public.disciplines      disc_s on disc_s.id = sess.discipline_id
  where a.user_id = (select auth.uid())
    and (p_from is null or wa.scheduled_date >= p_from)
    and (p_to   is null or wa.scheduled_date <= p_to)
  order by wa.scheduled_date, wa.scheduled_time nulls first;
$$;

comment on function public.athlete_prescription(date, date) is
  'BORRADOR F1. Contrato de lectura del atleta: entreno YA RESUELTO (warmup/'
  'cooldown por precedencia espejando effective-segments.ts, segmentos, '
  'planned_duration_s/planned_tss YA persistidos sin recalcular, nombre/objetivo/'
  'zona de bloque, disciplina, custom_description para fuerza). Filtra por '
  'athletes.user_id = auth.uid(). NO APLICAR sin revisión + verificación en vivo.';

grant execute on function public.athlete_prescription(date, date) to authenticated;


-- ----------------------------------------------------------------------------
-- §2-bis (ALTERNATIVA, comentada) — VIEW security_invoker plana
-- ----------------------------------------------------------------------------
-- Si el humano prefiere una VISTA en vez de RPC (p.ej. para .select() directo
-- con filtros arbitrarios desde el cliente), el esqueleto sería:
--
--   create view public.athlete_prescription_v
--   with (security_invoker = true) as
--   select ... (mismas columnas que la RPC, sin p_from/p_to) ...
--   from public.workout_assignments wa
--     join ... periodizations ... athletes a ...
--   where a.user_id = (select auth.uid());
--
-- security_invoker=true (Postgres 15+) hace que la vista respete la RLS del
-- QUE CONSULTA (el atleta), no la del creador — imprescindible aquí, si no la
-- vista filtraría por el rol que la creó. VERIFICAR la versión de Postgres del
-- proyecto soporta security_invoker (Supabase actual sí; confirmar en vivo).
-- Contra: no puede empujar el rango de fechas al planner tan limpio como la RPC.


-- ============================================================================
-- §3. RLS — lo que falta y por qué (LEER ANTES DE APLICAR)
-- ============================================================================
-- security_invoker (RPC/VIEW) = la RLS de las tablas base aplica al atleta.
-- security definer = saltaría RLS (peligroso aquí: expondría entrenos de otros
-- atletas si el WHERE fallara). El borrador usa INVOKER y confía en RLS + el
-- WHERE por auth.uid(). Recomendación: mantener INVOKER.
--
-- COBERTURA RLS ACTUAL (verificada):
--   • workout_assignments: el atleta ya lee sus asignaciones hoy
--     (entrenos-atleta/lib/athlete/queries.ts:193-208 funciona en prod) → existe
--     una policy de SELECT del atleta. ⚠️  Confirmar su nombre/USING exactos en
--     vivo (no está en las migraciones que pude leer; periodization_schema.sql:110
--     solo define wa_owner del coach).
--   • workout_sessions → policy workout_sessions_athlete_read, USING
--     fn_session_visible_to_athlete(id) (migración 20260629110000_...:49-50).
--     ‼️  fn_session_visible_to_athlete SOLO comprueba wa.session_id
--        (20260629110000_...:10-18). NO cubre las sesiones referenciadas por
--        wa.override_warmup_session_id, wa.override_cooldown_session_id, ni por
--        workout_blocks.default_warmup/cooldown_session_id.
--   • session_segments → policy session_segments_read, USING owner_user_id IS NULL
--     OR owner_user_id = auth.uid() (migración 20260526250000_...:59-67). Las
--     piezas de CATÁLOGO (owner_user_id NULL) las lee cualquiera autenticado; una
--     pieza de warmup/cooldown creada por el COACH (owner_user_id = coach) queda
--     OCULTA al atleta.
--
-- CONSECUENCIA SI SE APLICA TAL CUAL:
--   Con security_invoker, athlete_effective_segments hará un scan de
--   session_segments de la pieza de override; si esa pieza:
--     - es de catálogo (owner NULL) → visible → OK.
--     - es coach-owned → INVISIBLE → el override se PIERDE en silencio (el atleta
--       vería el warmup del base o ninguno). Es exactamente el gap G16 del plan.
--
-- LO QUE FALTA (una migración de RLS aparte, en el repo coach), a decidir:
--   Opción A (recomendada): ampliar fn_session_visible_to_athlete para que
--     devuelva true también si p_session_id aparece en override_warmup_session_id,
--     override_cooldown_session_id de alguna asignación del atleta, O como
--     default_warmup/cooldown_session_id del bloque de un workout asignado al
--     atleta. Así workout_sessions_athlete_read cubre las 3 rutas.
--   Opción B: nueva SECURITY DEFINER fn_segment_visible_to_athlete(session_id)
--     con la misma lógica ampliada, y una policy session_segments_athlete_read
--     que la use (hoy session_segments NO tiene policy específica de atleta:
--     depende de owner NULL).
--   En ambos casos: STABLE, SECURITY DEFINER, set search_path=public, y GRANT
--   EXECUTE a authenticated (mismo patrón que las fn_ existentes).
--
--   El helper athlete_effective_segments hereda esa cobertura automáticamente
--   (es INVOKER). NO usar security definer en el helper para "esquivar" el gap:
--   eso abriría segmentos de sesiones ajenas.
-- ============================================================================
