-- workout_week_steps: eje PELDAÑO-SEMANA de la doctrina de escalera
-- (docs/specs/autoria-directa-entrenador/doctrina-escalera.md §1 — "el
-- hallazgo estructural: 'peldaño' son DOS ejes, no uno").
--
-- CONTEXTO. Hoy `workouts.variation_index` (1..10) es el eje PELDAÑO-TIER:
-- misma dosis, más/menos fragmentación (más continuo cuanto más alto). El
-- coach, mirando el panel, pidió el eje ortogonal que faltaba: para CADA
-- peldaño, la rampa semanal (semana 1, 2, 3) que lleva hasta el entreno FINAL
-- que ya existe — "los peldaños y en cada columna la progresión semana 1 2 3
-- y la 4 sería el entreno final, que es el que se muestra ahora".
--
-- POR QUÉ NO SE CALCULA. `workout_blocks.progression_rules` (resolveWithRule,
-- lib/library/block-resolver.ts) sería el camino natural para derivar
-- semanas, pero 410 de 411 bloques lo tienen NULL — no hay fórmula de la que
-- derivar las 3 semanas. Es CONTENIDO a generar/guardar, igual que los
-- peldaños mismos hoy.
--
-- POR QUÉ NO ES `workout_variations`. Esa tabla ya usa una columna
-- `week_in_meso`, pero está keyed por (block_id, level_n, week) — el eje
-- NIVEL del atleta, no el eje PELDAÑO (variation_index) de esta feature. Está
-- huérfana (sin escritor conocido en el código actual) y no sirve para esto;
-- no se toca.
--
-- POR QUÉ TABLA HIJA NUEVA Y NO COLUMNAS EN `workouts`. El workout existente
-- YA ES la semana FINAL; las semanas 1-3 cuelgan de él. Con una columna
-- `week` en `workouts`, cada consulta actual que asume "una fila workouts por
-- (block_id, variation_index)" — resolveCatalogWorkout, la escalera del
-- catálogo (getCatalogSheet), la propagación de familia (propagateFamily) —
-- empezaría a recibir hasta 4 filas por peldaño y rompería EN SILENCIO (el
-- modo de fallo que este proyecto lleva una semana cazando, ver doctrina
-- §5.bis). Con esta tabla hija NUEVA, CERO consultas existentes cambian de
-- forma: siguen viendo exactamente una fila `workouts` por peldaño; las
-- semanas 1-3 son un add-on opcional que solo lee quien las pida
-- explícitamente (join a workout_week_steps).
create table if not exists public.workout_week_steps (
  id           integer generated always as identity primary key,
  workout_id   integer not null references public.workouts(id) on delete cascade,
  -- 1, 2 o 3 — la semana 4 (final) NO vive aquí: es workouts.description del
  -- propio peldaño (columna FINAL del panel, sin cambios).
  week_in_meso smallint not null check (week_in_meso between 1 and 3),
  description  text not null check (btrim(description) <> ''),
  -- Estructura parseada opcional (mismo shape que workouts.structure). NULL
  -- permitido a propósito: el panel de hoy solo guarda texto libre; parsear
  -- la rampa semanal a WorkoutStructure es trabajo futuro, no de esta feature.
  structure    jsonb,
  created_at   timestamptz not null default now(),
  -- Una fila por (peldaño, semana): el guardado es upsert por esta clave.
  unique (workout_id, week_in_meso)
);

comment on table public.workout_week_steps is
  'Eje PELDAÑO-SEMANA (doctrina-escalera.md §1): rampa semanal (semana 1..3) '
  'de UN peldaño del catálogo (workouts.variation_index) hasta su entreno '
  'FINAL, que es el propio workouts.description ya existente. Cuelga de '
  'workouts (no columnas nuevas ahí) para que ninguna consulta existente que '
  'asuma una fila por (block_id, variation_index) cambie de forma — ver '
  'comentario de diseño completo en la migración '
  '20260802120000_workout_week_steps.sql. progression_rules NO puede derivar '
  'estas semanas (410/411 bloques NULL): es contenido a generar/guardar, '
  'igual que los peldaños. NO es workout_variations (esa tabla es el eje '
  'NIVEL vía week_in_meso × level_n, huérfana, sin relación con esto).';

comment on column public.workout_week_steps.week_in_meso is
  '1, 2 o 3. La semana final (columna FINAL del panel) NO vive aquí: es '
  'workouts.description del propio peldaño.';

comment on column public.workout_week_steps.structure is
  'Estructura parseada opcional (mismo shape que workouts.structure). NULL '
  'permitido: hoy el panel solo guarda texto libre; parsear es trabajo futuro.';

create index if not exists workout_week_steps_workout_id_idx
  on public.workout_week_steps (workout_id);

alter table public.workout_week_steps enable row level security;

-- ---------------------------------------------------------------------------
-- RLS — replica el mecanismo de `workouts` / `workout_blocks`.
-- ---------------------------------------------------------------------------
-- Verificado vía migraciones (sin acceso a pg_policy en vivo desde este
-- entorno — MCP de Supabase no autorizado aquí; revisar contra la policy real
-- antes de aplicar si algo no cuadra):
--   - SELECT: "workout_blocks_read_authenticated" / "workouts_read_authenticated"
--     (20260525160000_catalog_rls_policies.sql) → to authenticated using (true).
--   - WRITE: "workout_blocks_write_coach" / "workouts_write_coach"
--     (20260603130000_catalog_rls_coach_only_writes.sql) → to authenticated,
--     exists(profiles.role = 'coach'). OJO: esa policy NO compara
--     owner_user_id (confirmado explícitamente en el comentario de diseño de
--     20260727100000_claim_catalog_families_to_coach.sql: "la policy de
--     escritura ... ya exige solo profiles.role = 'coach' — NO compara con
--     owner_user_id"). owner_user_id es un campo de aplicación (ownership/
--     claim), no un predicado de RLS. Esta tabla replica el MISMO mecanismo
--     real (rol coach), no una versión inventada con owner_user_id.
--
-- Encadenada vía workout_id → workouts.block_id → workout_blocks para que la
-- fila de semana solo sea escribible si su peldaño y su bloque existen de
-- verdad. Esa cadena de 3 tablas (workout_week_steps + workouts +
-- workout_blocks, las dos últimas con RLS propia) dentro de un EXISTS es
-- justo el patrón que ya causó timeouts 57014 por expansión de policies en
-- cascada en otras tablas de este proyecto — la solución establecida es
-- envolver el chequeo en una función SECURITY DEFINER (salta la RLS interna,
-- se evalúa una sola vez): mismo patrón que
-- `fn_session_visible_to_athlete`/`fn_microcycle_managed_by_coach`
-- (20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql) y
-- `fn_athlete_managed_by_coach` (20260720120000_athlete_threshold_proposals.sql).
create or replace function public.fn_workout_week_step_writable(p_workout_id integer)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.workouts w
    join public.workout_blocks wb on wb.id = w.block_id
    where w.id = p_workout_id
      and exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role = 'coach'
      )
  );
$$;

comment on function public.fn_workout_week_step_writable(integer) is
  'true si p_workout_id referencia un peldaño real (workouts -> workout_blocks) '
  'Y el usuario autenticado es coach (profiles.role). SECURITY DEFINER para '
  'que el EXISTS sobre workouts/workout_blocks no reevalue sus propias '
  'policies RLS dentro de la policy de workout_week_steps (misma razón que '
  'los fn_* de 20260629110000 y 20260720120000 — evita la cascada que causó '
  'los timeouts 57014).';

revoke execute on function public.fn_workout_week_step_writable(integer) from anon, public;
grant execute on function public.fn_workout_week_step_writable(integer) to authenticated;

drop policy if exists "workout_week_steps_read_authenticated" on public.workout_week_steps;
create policy "workout_week_steps_read_authenticated"
  on public.workout_week_steps
  for select
  to authenticated
  using (true);

drop policy if exists "workout_week_steps_write_coach" on public.workout_week_steps;
create policy "workout_week_steps_write_coach"
  on public.workout_week_steps
  for all
  to authenticated
  using (public.fn_workout_week_step_writable(workout_id))
  with check (public.fn_workout_week_step_writable(workout_id));
