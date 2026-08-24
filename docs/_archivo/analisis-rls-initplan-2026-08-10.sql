-- ============================================================================
-- PROPUESTA — NO ES UNA MIGRACION EN ORDEN (a proposito, sin prefijo de fecha:
-- para que ninguna herramienta la recoja por accidente).
-- ============================================================================
--
-- ESTADO (2026-08-10): las 12 policies de §1/§2 de este fichero SI se
-- aplicaron, verificadas linea a linea contra pg_policies en vivo, dentro de
-- `supabase/migrations/20260810120000_rls_initplan_auth_uid_wrap_batch1.sql`
-- (que ademas amplia la cobertura a 26 policies mas — 36 de las 59 que marcaba
-- el advisor `auth_rls_initplan`). Este fichero se conserva como el analisis
-- original de origen; el estado real vivo esta en el fichero de arriba. Quedan
-- 23 policies sin tocar (documentadas alli): push_subscriptions, strava_*,
-- workout_blocks/tags/variations/families, workouts_write_coach.
--
-- Generada por la investigacion research/rls-security-definer-timeout
-- (2026-08-10, agente delegado). SOLO LECTURA se uso para producir esto: se
-- inspecciono pg_policies/pg_proc y los advisors de Supabase, NUNCA se aplico
-- nada. El coach decide si esto se pega en el SQL Editor.
--
-- ----------------------------------------------------------------------------
-- QUE ES ESTO
-- ----------------------------------------------------------------------------
-- El advisor de rendimiento de Supabase (`auth_rls_initplan`) marca HOY 64
-- policies cuyo USING/WITH CHECK llama a `auth.uid()` (o `auth.role()`) SIN
-- envolverlo en `(select auth.uid())`. Sin el `select`, Postgres reevalua la
-- funcion UNA VEZ POR FILA; envuelta, el planner la resuelve como InitPlan
-- (una sola vez por consulta) cuando puede.
--
-- ESTE FICHERO NO ES EL ARREGLO DEL PROBLEMA GRAVE. El coste real medido
-- (informe research/rls-security-definer-timeout) esta en la llamada opaca a
-- las funciones `fn_*` (SECURITY DEFINER + SET search_path, ~114-190
-- microsegundos por fila via el join de 4-5 tablas que llevan dentro) y en
-- la CASCADA todavia viva en periodizations_owner/mesocycles_owner/
-- microcycles_owner/session_segments_owner_write/session_segments_read
-- (arreglada en supabase/migrations/20260810100000_rls_coach_chain_security_definer_fix_57014.sql,
-- que esta commiteado pero NO APLICADO — eso es lo urgente, no esto).
--
-- Esto es la mejora BARATA y de riesgo casi nulo: `auth.uid()` es una funcion
-- STABLE simple (una lectura de GUC + cast), no un join de 5 tablas. Envolverla
-- ahorra la re-evaluacion de ESA llamada barata; no toca el join interno de los
-- helpers `fn_*` (que siguen siendo opacos aunque esten envueltos: ya lo estan
-- todos, ver el informe). El ahorro por fila aqui es pequeno comparado con el
-- de los `fn_*`, pero el riesgo de aplicarlo tambien lo es: es un cambio
-- puramente SINTACTICO, no cambia que fila es visible para quien.
--
-- ----------------------------------------------------------------------------
-- ALCANCE DE ESTE FICHERO: PARCIAL, a proposito
-- ----------------------------------------------------------------------------
-- El advisor marca 64 policies. Este fichero cubre solo las de mas trafico
-- (athletes, profiles, el hilo de chat IA) — las que un LLM puede verificar a
-- ojo, una por una, contra su definicion original, sin arriesgarse a
-- reescribir mal una expresion de seguridad por lote/regex. Las ~50 restantes
-- (goal_events, workout_blocks, strava_*, athlete_physiology,
-- mesocycle_discipline_intent, workout_session_tags, workout_tag_assignments,
-- athlete_field_history, athlete_performance_history, plan_warnings_owner,
-- periodization_day_preferences_owner, ai_plan_proposals, ai_assignment_decisions,
-- workout_families_write_coach, workouts_write_coach, adl_owner, ...) quedan
-- para una pasada aparte — la query del §3 de abajo las lista todas, en vivo.
--
-- CADA policy de abajo lleva ARRIBA su definicion ORIGINAL (leida de
-- pg_policies el 2026-08-10) para que se pueda comparar a ojo: el UNICO cambio
-- es envolver `auth.uid()` → `(select auth.uid())`. Ningun operador, ninguna
-- tabla, ninguna columna cambia.
--
-- IDEMPOTENTE (alter policy no falla si no hay cambios reales que aplicar).
--
-- ============================================================================
-- §1  athletes — la tabla raiz. La consultan fetchAthletesList/fetchAthleteById
--     Y ademas se escanea DENTRO de cada llamada a fn_athlete_managed_by_coach/
--     fn_athlete_is_self (aunque ESAS ya usan (select auth.uid()) internamente:
--     ver el informe, todas las fn_* ya cumplen esta regla).
-- ============================================================================

-- ANTES: qual = "(coach_id = auth.uid())"
alter policy "athletes_owner" on public.athletes
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

-- ANTES: qual = "(user_id = auth.uid())"
alter policy "athletes_self_read" on public.athletes
  using (user_id = (select auth.uid()));


-- ============================================================================
-- §2  profiles + hilo de chat IA (ai_conversations/ai_messages/ai_usage/
--     ai_voice_transcripts/ai_workout_proposals) — alto trafico (ver
--     engram project_consumo_ia_por_tarea: chat es de las tareas con mas uso).
-- ============================================================================

-- ANTES: qual = "(auth.uid() = id)"
alter policy "profiles_select_own" on public.profiles
  using (( select auth.uid()) = id);

-- ANTES: with_check = "(auth.uid() = id)"
alter policy "profiles_insert_own" on public.profiles
  with check ((select auth.uid()) = id);

-- ANTES: qual = "(auth.uid() = id)"
alter policy "profiles_update_own" on public.profiles
  using (( select auth.uid()) = id);

-- ANTES: qual/with_check = "(user_id = auth.uid())"
alter policy "ai_conversations_owner" on public.ai_conversations
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ANTES: qual/with_check = EXISTS (select 1 from ai_conversations c where c.id = ai_messages.conversation_id and c.user_id = auth.uid())
-- OJO: esto es un EXISTS de UN salto contra `ai_conversations`, que tiene su
-- PROPIA RLS (la de arriba, ai_conversations_owner). Es el mismo patron de
-- "EXISTS contra tabla con RLS" que en la cadena de periodizacion causa
-- cascada — pero aqui es UN salto contra una tabla con policy SIMPLE (columna
-- indexada, sin mas EXISTS dentro), no una cadena de 3-4. El riesgo de
-- cascada real es bajo; se envuelve el auth.uid() y se deja así. Si algun dia
-- ai_messages duele en EXPLAIN, es candidato al mismo patron fn_* que
-- workout_assignments.
alter policy "ai_messages_owner" on public.ai_messages
  using (EXISTS (
    select 1 from public.ai_conversations c
    where c.id = ai_messages.conversation_id and c.user_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.ai_conversations c
    where c.id = ai_messages.conversation_id and c.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = "(user_id = auth.uid())"
alter policy "ai_usage_owner" on public.ai_usage
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ANTES: qual/with_check = "(user_id = auth.uid())"
alter policy "ai_voice_transcripts_owner" on public.ai_voice_transcripts
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ANTES: qual/with_check = "(user_id = auth.uid())"
alter policy "ai_proposals_owner" on public.ai_workout_proposals
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));


-- ============================================================================
-- §3  Verificacion — correr ANTES y DESPUES de pegar esto
-- ============================================================================
--
-- 3.1 Estructural: deben desaparecer EXACTAMENTE las 12 filas de arriba de
--     este listado (deben seguir apareciendo las ~52 que este fichero NO toca):
--
--   select tablename, policyname, cmd, qual, with_check
--   from pg_policies
--   where schemaname = 'public'
--     and (
--       (qual is not null and qual ~ 'auth\.(uid|role)\(\)'
--            and qual !~ '\(\s*SELECT\s+auth\.(uid|role)\(\)')
--       or
--       (with_check is not null and with_check ~ 'auth\.(uid|role)\(\)'
--            and with_check !~ '\(\s*SELECT\s+auth\.(uid|role)\(\)')
--     )
--   order by tablename, policyname;
--
-- 3.2 Semantica: CERO cambios de que fila ve quien. Reproduce, impersonando
--     con set_config('request.jwt.claims', ...) + set local role authenticated
--     dentro de begin/rollback (mismo patron que
--     20260809160000_rls_strength_items_security_definer_fix_57014.sql §4),
--     ANTES y DESPUES de aplicar:
--       - un coach ve sus propios atletas (`select count(*) from athletes`)
--         y NINGUNO ajeno (join contra `coach_id <> el suyo` debe dar 0)
--       - un atleta ve su propio perfil de `profiles` y NINGUN otro
--       - el numero de conversaciones/mensajes/usage visibles no cambia
--     Los dos numeros (antes/despues) tienen que coincidir EXACTAMENTE fila
--     por fila, no solo en cantidad.
--
-- 3.3 Rendimiento (opcional, el ahorro aqui es pequeño): EXPLAIN (ANALYZE,
--     BUFFERS) sobre `select * from athletes` impersonando al coach de mas
--     atletas, ANTES/DESPUES — se espera que el InitPlan de auth.uid() pase de
--     evaluarse potencialmente por fila a una vez por consulta.
