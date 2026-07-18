-- P1 rendimiento: statement timeouts 57014 EN VIVO en /periodization/[id] y
-- /library (paginas de 11-62s). Investigacion puntual sobre las queries
-- citadas en los logs:
--   [fetchPeriodizationById] query2 (assignments)      -- lib/periodization/queries.ts
--   [fetchPeriodizationFoto] assignments / zone_targets -- lib/periodization/fetch-foto-core.ts
--   [fetchUserSessions] segments                        -- lib/periodization/queries.ts
--   GET /api/library/recent-workouts                    -- fetchRecentAssignedWorkouts
-- Continua el trabajo de 20260604160000_perf_indexes.sql (indices) y de
-- 20260629100000_optimize_rls_auth_uid_initplan.sql /
-- 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql (RLS).
--
-- ---------------------------------------------------------------------------
-- ANALISIS -- que YA esta indexado (verificado contra lib/database.types.ts +
-- migraciones previas; nada de esto se toca, se deja documentado para que no
-- se re-investigue en el proximo susto de 57014):
--
--   * workout_assignments(microcycle_id[, scheduled_date])
--       Ya cubierto por wa_microcycle_idx y wa_micro_date_idx
--       (20260524190000_periodization_schema.sql / 20260604160000_perf_indexes.sql).
--       El enunciado de la tarea sugeria probar
--       `workout_assignments(periodization_id, assigned_date)` -- verificado
--       contra lib/database.types.ts: NINGUNA de las dos columnas existe en
--       workout_assignments (la fecha se llama `scheduled_date`; periodization
--       se alcanza solo via microcycle_id -> microcycles.mesocycle_id ->
--       mesocycles.periodization_id). No se crea ese indice: seria sobre
--       columnas inventadas.
--   * session_segments(session_id)
--       Ya cubierto por session_segments_session_idx
--       (20260526250000_workout_sessions_and_seed.sql).
--   * microcycle_zone_targets(microcycle_id)
--       Ya cubierto: microcycle_id es la columna LIDER de la primary key
--       compuesta (microcycle_id, zone_code)
--       (20260603150000_training_methodologies.sql).
--   * microcycle_plan_volume(microcycle_id)
--       Ya cubierto: microcycle_id es la columna lider del unique constraint
--       (microcycle_id, discipline_id) que usa seed_microcycle_plan_volume()
--       como ON CONFLICT target (20260616120000_seed_microcycle_plan_volume_rpc.sql).
--   * microcycle_tests(microcycle_id)
--       Ya cubierto: microcycle_id ES la primary key (tabla 1:1 con
--       microcycles -- isOneToOne en lib/database.types.ts).
--
-- Indices REALMENTE faltantes (los 3 de abajo). Los tres viven en tablas que
-- fueron creadas directamente contra la BD remota (no hay `create table` para
-- microcycle_zone_distribution/ai_plan_proposals en supabase/migrations/ --
-- confirmado con grep); sus columnas se verificaron contra
-- lib/database.types.ts, no se inventa ninguna.
-- ---------------------------------------------------------------------------

-- 1. microcycle_zone_distribution: a diferencia de sus 3 tablas hermanas de
--    "foto" (microcycle_plan_volume / microcycle_tests / microcycle_zone_targets,
--    todas cubiertas arriba), esta tiene una PK propia `id` serial SIN que
--    microcycle_id sea columna lider de ningun unique constraint conocido.
--    Sirve fetchPeriodizationFotoWithClient's leg "zone_dist"
--    (lib/periodization/fetch-foto-core.ts): .in("microcycle_id", allMicrocycleIds),
--    parte del mismo Promise.all que las legs "assignments"/"zone_targets"
--    citadas en el log.
create index if not exists microcycle_zone_distribution_microcycle_idx
  on public.microcycle_zone_distribution(microcycle_id);

comment on index public.microcycle_zone_distribution_microcycle_idx is
  'Sirve fetchPeriodizationFotoWithClient leg "zone_dist" (lib/periodization/fetch-foto-core.ts): .in("microcycle_id", allMicrocycleIds). Sin este indice, la tabla se recorre entera (seq scan) en cada carga de /periodization/[id].';

-- 2. ai_workout_proposals: usada por fetchPendingProposalsByPeriodization Q1
--    (lib/periodization/queries.ts), cargada en el MISMO Promise.all que
--    fetchUserSessions/fetchPeriodizationFoto en
--    app/(app)/periodization/[id]/page.tsx. La query filtra
--    .eq("status", "pending").in("microcycle_id", microcycleIds); los indices
--    existentes -- ai_proposals_user_status_idx(user_id, status, created_at) y
--    ai_proposals_batch_idx(batch_id) -- no sirven para microcycle_id (no lo
--    incluyen, y user_id no es columna lider util para esta query ya que no
--    se filtra por user_id explicitamente). Indice parcial (mismo idioma que
--    workout_sessions_template_idx en 20260604160000_perf_indexes.sql): solo
--    cubre el status realmente consultado.
create index if not exists ai_workout_proposals_microcycle_pending_idx
  on public.ai_workout_proposals(microcycle_id)
  where status = 'pending';

comment on index public.ai_workout_proposals_microcycle_pending_idx is
  'Sirve fetchPendingProposalsByPeriodization Q1 (lib/periodization/queries.ts): .eq(status,pending).in(microcycle_id,...). Cargada junto a fetchPeriodizationFoto/fetchUserSessions en /periodization/[id]. Los indices existentes (user_id,status,created_at) y (batch_id) no cubren microcycle_id.';

-- 3. ai_plan_proposals: usada por fetchAiPlanProposalsByPeriodization
--    (lib/periodization/queries.ts), tambien cargada en /periodization/[id].
--    Filtra .eq("periodization_id", periodizationId) -- esta tabla no tiene
--    NINGUN indice hoy (creada fuera del historial de migraciones, igual que
--    microcycle_zone_distribution).
create index if not exists ai_plan_proposals_periodization_idx
  on public.ai_plan_proposals(periodization_id);

comment on index public.ai_plan_proposals_periodization_idx is
  'Sirve fetchAiPlanProposalsByPeriodization (lib/periodization/queries.ts): .eq(periodization_id, ...). Cargada en /periodization/[id]. La tabla no tenia ningun indice.';

-- ---------------------------------------------------------------------------
-- NOTA para el proximo round (fuera de alcance de esta migracion, que es solo
-- de INDICES): la causa mas probable de que "[fetchPeriodizationById] query2
-- (assignments)" y "[fetchPeriodizationFoto] zone_targets" SIGAN dando 57014
-- pese a que sus columnas de filtro YA estan indexadas (ver analisis arriba)
-- no es de indices sino de RLS. Las policies:
--   - wa_owner            (workout_assignments, 20260524190000_periodization_schema.sql)
--   - microcycles_owner   (microcycles, idem)
--   - mesocycles_owner    (mesocycles, idem)
--   - periodizations_owner(periodizations, idem)
--   - microcycle_zone_targets_coach_owner / _athlete_read
--     (microcycle_zone_targets, 20260603150000_training_methodologies.sql)
-- siguen usando el patron SIN optimizar (auth.uid() crudo, no envuelto en
-- `(select auth.uid())`, y EXISTS anidado contra otras tablas TAMBIEN con RLS)
-- que 20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql ya
-- diagnostico y arreglo para microcycle_plan_volume / microcycle_tests /
-- microcycle_zone_distribution / workout_sessions ("el planner expande
-- politicas en cascada (162 subplans) -> planning lento -> timeouts 57014").
-- Las funciones SECURITY DEFINER de ese arreglo (fn_microcycle_owned_by_athlete,
-- fn_microcycle_managed_by_coach) ya existen y son genericas sobre
-- microcycle_id -- wa_owner y las policies de microcycle_zone_targets son
-- candidatas estructuralmente identicas para reusarlas. Es un cambio de
-- POLICY de seguridad, no un indice: queda fuera de esta migracion a
-- proposito (necesita su propia revision + forma de verificar contra la BD
-- viva, que este sandbox no tiene).
