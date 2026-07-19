-- Perf: workout_assignments (wa_owner) y microcycle_zone_targets
-- (_coach_owner / _athlete_read) se quedaron FUERA de las dos rondas previas
-- de arreglo de RLS:
--   - 20260629100000_optimize_rls_auth_uid_initplan.sql (envolver auth.uid()
--     en (select auth.uid()) para initplan) tocó microcycle_plan_volume /
--     microcycle_tests / microcycle_zone_distribution / workout_sessions,
--     pero NO estas dos tablas.
--   - 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql
--     (mover el EXISTS a funciones SECURITY DEFINER para evitar que el
--     planner expanda políticas en cascada -- "162 subplans" -- contra
--     microcycles/mesocycles/periodizations/athletes, todas también con RLS)
--     tampoco las tocó, aunque diagnosticó exactamente el mismo patrón.
--   - 20260718120000_perf_indexes_57014.sql confirmó (análisis en vivo, ver
--     su NOTA final) que los índices YA estaban cubiertos para ambas tablas
--     y que la causa real de que /periodization/[id] siguiera tardando
--     30-60s y sirviendo datos parciales (semanas de marzo/abril con
--     asignaciones reales en BD pero invisibles en la UI cuando ese lote de
--     la query recibía 57014) es esta RLS sin migrar al patrón
--     security-definer. Dejó "wa_owner y las policies de microcycle_zone_targets
--     son candidatas estructuralmente idénticas para reusar" las funciones
--     ya creadas -- este fichero ejecuta exactamente eso.
--
-- Reusa (sin crear nada nuevo) las funciones SECURITY DEFINER de
-- 20260629110000, genéricas sobre microcycle_id y ya GRANTed a authenticated:
--   public.fn_microcycle_owned_by_athlete(uuid) -- atleta ve lo suyo (a.user_id)
--   public.fn_microcycle_managed_by_coach(uuid) -- coach gestiona lo suyo (a.coach_id)
--
-- Cambio de RENDIMIENTO, no de permisos: cada USING/WITH CHECK de abajo
-- reproduce LÍNEA A LÍNEA el mismo join chain (microcycles -> mesocycles ->
-- periodizations -> athletes) y la misma columna de comparación
-- (a.coach_id / a.user_id) que la policy que reemplaza -- solo cambia DÓNDE
-- vive el EXISTS (dentro de la función SECURITY DEFINER, que salta la RLS
-- interna de esas 4 tablas, en vez de inline en la policy). Se verifica
-- policy por policy en el comentario que la precede.
--
-- drop policy IF EXISTS + create policy (en vez de `alter policy`, que es lo
-- que usó 20260629110000) para que este fichero sea reaplicable sin
-- depender de que la policy previa exista con ese nombre exacto -- drop +
-- create sigue siendo solo catálogo (sin reescritura de tabla), así que es
-- igual de seguro aplicarlo en caliente.

-- ============================================================
-- workout_assignments: única policy, "wa_owner" (FOR ALL, sin "to" ->
-- aplica a cualquier rol; en la práctica solo el coach autenticado cumple el
-- chequeo de coach_id). NO existe hoy una policy de lectura para el atleta
-- en esta tabla -- no se añade ninguna, solo se reescribe la existente.
-- Original (20260524190000_periodization_schema.sql):
--   using (exists (
--     select 1 from public.microcycles mc
--     join public.mesocycles m on m.id = mc.mesocycle_id
--     join public.periodizations p on p.id = m.periodization_id
--     join public.athletes a on a.id = p.athlete_id
--     where mc.id = microcycle_id and a.coach_id = auth.uid()
--   ))
-- fn_microcycle_managed_by_coach(uuid) hace exactamente este EXISTS
-- (mismo join chain, mismo a.coach_id = (select auth.uid())) parametrizado
-- por microcycle_id -- coincide 1:1.
-- ============================================================
drop policy if exists "wa_owner" on public.workout_assignments;
create policy "wa_owner" on public.workout_assignments
  for all
  using (public.fn_microcycle_managed_by_coach(microcycle_id))
  with check (public.fn_microcycle_managed_by_coach(microcycle_id));

comment on policy "wa_owner" on public.workout_assignments is
  'Coach gestiona (CRUD) las asignaciones de sus atletas via microcycle_id -> microcycles -> mesocycles -> periodizations -> athletes.coach_id. Reescrita a fn_microcycle_managed_by_coach() (SECURITY DEFINER, ver 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql) para evitar la expansion en cascada de RLS (162 subplans) que causaba timeouts 57014 en /periodization/[id], confirmado en vivo en 20260718120000_perf_indexes_57014.sql. Misma semantica exacta que la policy anterior (mismo join chain, misma comparacion de coach_id) -- solo cambia donde vive el EXISTS.';

-- ============================================================
-- microcycle_zone_targets: 2 policies, coach FOR ALL + atleta FOR SELECT.
-- Originales (20260603150000_training_methodologies.sql), ambas "to authenticated":
--   coach_owner using/with check -> EXISTS ... a.coach_id = auth.uid()
--   athlete_read using           -> EXISTS ... a.user_id  = auth.uid()
-- Mismo join chain que arriba (microcycles -> mesocycles -> periodizations
-- -> athletes) -- fn_microcycle_managed_by_coach/fn_microcycle_owned_by_athlete
-- coinciden 1:1 igual que para workout_assignments.
-- ============================================================
drop policy if exists "microcycle_zone_targets_coach_owner" on public.microcycle_zone_targets;
create policy "microcycle_zone_targets_coach_owner"
  on public.microcycle_zone_targets
  for all
  to authenticated
  using (public.fn_microcycle_managed_by_coach(microcycle_id))
  with check (public.fn_microcycle_managed_by_coach(microcycle_id));

comment on policy "microcycle_zone_targets_coach_owner" on public.microcycle_zone_targets is
  'Coach gestiona (CRUD) los % de zona objetivo de sus microciclos. Reescrita a fn_microcycle_managed_by_coach() (SECURITY DEFINER, ver 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql) -- mismo precedente y mismo motivo que wa_owner en este fichero. Misma semantica exacta -- solo cambia donde vive el EXISTS.';

drop policy if exists "microcycle_zone_targets_athlete_read" on public.microcycle_zone_targets;
create policy "microcycle_zone_targets_athlete_read"
  on public.microcycle_zone_targets
  for select
  to authenticated
  using (public.fn_microcycle_owned_by_athlete(microcycle_id));

comment on policy "microcycle_zone_targets_athlete_read" on public.microcycle_zone_targets is
  'Atleta lee (solo SELECT) los % de zona objetivo de sus propios microciclos. Reescrita a fn_microcycle_owned_by_athlete() (SECURITY DEFINER, ver 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql) -- mismo precedente y mismo motivo que wa_owner en este fichero. Misma semantica exacta -- solo cambia donde vive el EXISTS.';
