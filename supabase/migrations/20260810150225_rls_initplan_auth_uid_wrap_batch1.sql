-- ============================================================================
-- RLS: envolver auth.uid()/auth.role() en (select ...) — 36 de las 59 policies
-- que el advisor `auth_rls_initplan` marca hoy. Primera tanda verificada.
-- ============================================================================
--
-- SE APLICA A MANO en el SQL Editor del dashboard de Supabase (mismo criterio
-- que las migraciones RLS anteriores de este proyecto: hay drift entre el repo
-- y la base remota, `supabase db push` falla). ES IDEMPOTENTE: `alter policy`
-- no falla si no hay cambios reales que aplicar, y solo toca la cláusula que
-- se especifica (USING y/o WITH CHECK), dejando el resto de la policy intacta
-- (roles, `to`, comando).
--
-- Aplicado vía Supabase MCP apply_migration el 2026-08-10, verificado antes y
-- después (advisor auth_rls_initplan, barrido estructural, negativas de
-- aislamiento). Contexto completo: engram project entrenos-online, topic
-- research/rls-security-definer-timeout.
--
-- ----------------------------------------------------------------------------
-- ORIGEN Y ALCANCE
-- ----------------------------------------------------------------------------
-- Arranca de `PROPUESTA_NO_APLICADA_rls_initplan_auth_uid_wrap.sql` (§1 athletes
-- + §2 profiles/hilo de chat IA, 10 policies), verificado línea a línea contra
-- la definición EN VIVO de cada policy (pg_policies) antes de aplicar — las 10
-- coincidían EXACTAMENTE con lo que ese fichero documentaba como "ANTES".
--
-- Se AMPLÍA aquí a 26 policies más, cada una revisada individualmente contra su
-- definición en vivo (NUNCA por búsqueda-y-reemplazo en lote — ver el aviso del
-- propio fichero origen). Van en dos grupos según la forma del predicado:
--
--   TIER 1 — comparación de una sola columna/rol (`x = auth.uid()`,
--   `auth.role() = '...'`): riesgo mínimo, ninguna tabla anidada.
--
--   TIER 2 — EXISTS/IN de UN salto contra `athletes` o `ai_conversations`
--   (mismo patrón y mismo razonamiento que `ai_messages_owner` en el fichero
--   origen: la tabla referenciada tiene policies SIMPLES —sin EXISTS dentro—,
--   así que el riesgo de cascada es acotado a un nivel, no una cadena).
--
--   TIER 3 — EXISTS de DOS o TRES saltos (`ai_assignment_decisions`,
--   `mesocycle_discipline_intent`, `periodization_day_preferences`,
--   `plan_warnings`): el wrap es seguro (cambio puramente sintáctico, no
--   cambia qué fila ve quién) pero NO resuelve el riesgo de cascada de esas
--   cadenas — son de la MISMA clase que arregló
--   `20260810100000_rls_coach_chain_security_definer_fix_57014.sql` con
--   helpers `fn_*`, y ese fichero ya las lista en su §6 como deuda pendiente
--   (`plan_warnings_owner`, `periodization_day_preferences_owner`,
--   `mesocycle_discipline_intent_*` con el helper ya disponible). NO se tocan
--   más que el wrap aquí — el cambio de patrón a `fn_*` va aparte.
--
-- QUÉ QUEDA FUERA (documentado, no verificado con el mismo cuidado en esta
-- pasada — 23 de las 59): `push_subscriptions` (4), `strava_activities` (4),
-- `strava_activity_details` (2), `strava_athlete_meta` (2), `workout_blocks`
-- (3), `workout_families_write_coach` (1), `workout_session_tags` (3),
-- `workout_tag_assignments` (2), `workout_variations_write_authenticated` (1),
-- `workouts_write_coach` (1). Tráfico menor que la cadena de periodización, el
-- perfil de atleta y el copiloto IA (que sí se cubren aquí) — candidatas para
-- una tanda posterior con la misma verificación uno a uno.
--
-- ============================================================================
-- TIER 1 — comparación simple de una columna o de auth.role()
-- ============================================================================

-- ANTES: qual = "(coach_id = auth.uid())", with_check = igual
alter policy "athletes_owner" on public.athletes
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

-- ANTES: qual = "(user_id = auth.uid())"
alter policy "athletes_self_read" on public.athletes
  using (user_id = (select auth.uid()));

-- ANTES: qual = "(auth.uid() = id)"
alter policy "profiles_select_own" on public.profiles
  using ((select auth.uid()) = id);

-- ANTES: with_check = "(auth.uid() = id)"
alter policy "profiles_insert_own" on public.profiles
  with check ((select auth.uid()) = id);

-- ANTES: qual = "(auth.uid() = id)"
alter policy "profiles_update_own" on public.profiles
  using ((select auth.uid()) = id);

-- ANTES: qual/with_check = "(user_id = auth.uid())"
alter policy "ai_conversations_owner" on public.ai_conversations
  using      (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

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

-- ANTES: qual/with_check = "(coach_id = auth.uid())"
alter policy "coach_week_pattern_owner" on public.coach_week_pattern
  using      (coach_id = (select auth.uid()))
  with check (coach_id = (select auth.uid()));

-- ANTES: qual = "(auth.role() = 'authenticated'::text)"
alter policy "Authenticated read knowledge_chunks" on public.knowledge_chunks
  using ((select auth.role()) = 'authenticated'::text);

-- ANTES: qual = "(auth.role() = 'service_role'::text)", with_check ya NULL
-- (no se toca: alter sin especificar with_check deja el existente intacto).
alter policy "Service role manage knowledge_chunks" on public.knowledge_chunks
  using ((select auth.role()) = 'service_role'::text);

-- ANTES: qual = "(auth.role() = 'authenticated'::text)"
alter policy "Authenticated read knowledge_documents" on public.knowledge_documents
  using ((select auth.role()) = 'authenticated'::text);

-- ANTES: qual = "(auth.role() = 'service_role'::text)", with_check ya NULL
alter policy "Service role manage knowledge_documents" on public.knowledge_documents
  using ((select auth.role()) = 'service_role'::text);

-- ANTES: qual/with_check = "(auth.role() = 'service_role'::text)"
alter policy "afp_service_write" on public.athlete_family_progress
  using      ((select auth.role()) = 'service_role'::text)
  with check ((select auth.role()) = 'service_role'::text);


-- ============================================================================
-- TIER 2 — EXISTS/IN de UN salto contra athletes (o ai_conversations)
-- ============================================================================

-- ANTES: qual/with_check = EXISTS (select 1 from ai_conversations c where
--   c.id = ai_messages.conversation_id and c.user_id = auth.uid())
alter policy "ai_messages_owner" on public.ai_messages
  using (EXISTS (
    select 1 from public.ai_conversations c
    where c.id = ai_messages.conversation_id and c.user_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.ai_conversations c
    where c.id = ai_messages.conversation_id and c.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = ai_plan_proposals.athlete_id and a.coach_id = auth.uid())
alter policy "app_coach_all" on public.ai_plan_proposals
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = ai_plan_proposals.athlete_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = ai_plan_proposals.athlete_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_discipline_levels.athlete_id and a.coach_id = auth.uid())
alter policy "adl_owner" on public.athlete_discipline_levels
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_discipline_levels.athlete_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_discipline_levels.athlete_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual = EXISTS (select 1 from athletes a where
--   a.id = athlete_family_progress.athlete_id and a.coach_id = auth.uid())
alter policy "afp_coach_select" on public.athlete_family_progress
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_family_progress.athlete_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_field_history.athlete_id and a.user_id = auth.uid())
alter policy "afh_athlete_all" on public.athlete_field_history
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_field_history.athlete_id and a.user_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_field_history.athlete_id and a.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_field_history.athlete_id and a.coach_id = auth.uid())
alter policy "afh_coach_all" on public.athlete_field_history
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_field_history.athlete_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_field_history.athlete_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = "(athlete_id IN (select athletes.id from athletes
--   where athletes.user_id = auth.uid()))"
alter policy "goal_events_athlete_modify" on public.athlete_goal_events
  using (athlete_id in (
    select athletes.id from public.athletes where athletes.user_id = (select auth.uid())
  ))
  with check (athlete_id in (
    select athletes.id from public.athletes where athletes.user_id = (select auth.uid())
  ));

-- ANTES: qual = "(athlete_id IN (select athletes.id from athletes where
--   athletes.user_id = auth.uid()))"
alter policy "goal_events_athlete_select" on public.athlete_goal_events
  using (athlete_id in (
    select athletes.id from public.athletes where athletes.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = "(athlete_id IN (select athletes.id from athletes
--   where athletes.coach_id = auth.uid()))"
alter policy "goal_events_coach_modify" on public.athlete_goal_events
  using (athlete_id in (
    select athletes.id from public.athletes where athletes.coach_id = (select auth.uid())
  ))
  with check (athlete_id in (
    select athletes.id from public.athletes where athletes.coach_id = (select auth.uid())
  ));

-- ANTES: qual = EXISTS (select 1 from athletes a where
--   a.id = athlete_performance_history.athlete_id and a.user_id = auth.uid())
alter policy "aph_athlete_read" on public.athlete_performance_history
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_performance_history.athlete_id and a.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_performance_history.athlete_id and a.coach_id = auth.uid())
alter policy "aph_coach_all" on public.athlete_performance_history
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_performance_history.athlete_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_performance_history.athlete_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual = EXISTS (select 1 from athletes a where
--   a.id = athlete_physiology.athlete_id and a.user_id = auth.uid())
alter policy "athlete_physiology_athlete_read" on public.athlete_physiology
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_physiology.athlete_id and a.user_id = auth.uid())
alter policy "athlete_physiology_athlete_write" on public.athlete_physiology
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.user_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_physiology.athlete_id and a.coach_id = auth.uid())
alter policy "athlete_physiology_coach_rw" on public.athlete_physiology
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_physiology.athlete_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_thresholds.athlete_id and a.coach_id = auth.uid())
alter policy "athlete_thresholds_coach_rw" on public.athlete_thresholds
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_thresholds.athlete_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_thresholds.athlete_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from athletes a where
--   a.id = athlete_zone_overrides.athlete_id and a.coach_id = auth.uid())
alter policy "athlete_zone_overrides_coach_rw" on public.athlete_zone_overrides
  using (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_zone_overrides.athlete_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.athletes a
    where a.id = athlete_zone_overrides.athlete_id and a.coach_id = (select auth.uid())
  ));


-- ============================================================================
-- TIER 3 — EXISTS de DOS/TRES saltos. Wrap seguro, cascada NO resuelta aquí
-- (deuda ya anotada en 20260810100000 §6 — mismo helper fn_* ya existe para
-- mesocycle_discipline_intent y periodization_day_preferences/plan_warnings).
-- ============================================================================

-- ANTES: qual/with_check = EXISTS (select 1 from ai_plan_proposals p join
--   athletes a on a.id=p.athlete_id where p.id = ai_assignment_decisions.proposal_id
--   and a.coach_id = auth.uid())  -- 2 saltos: ai_plan_proposals + athletes
alter policy "aad_coach_all" on public.ai_assignment_decisions
  using (EXISTS (
    select 1 from public.ai_plan_proposals p
      join public.athletes a on a.id = p.athlete_id
    where p.id = ai_assignment_decisions.proposal_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.ai_plan_proposals p
      join public.athletes a on a.id = p.athlete_id
    where p.id = ai_assignment_decisions.proposal_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual = EXISTS (select 1 from mesocycles ms join periodizations p on
--   p.id=ms.periodization_id join athletes a on a.id=p.athlete_id where
--   ms.id = mesocycle_discipline_intent.mesocycle_id and a.user_id = auth.uid())
--   -- 3 saltos: mesocycles + periodizations + athletes
alter policy "mesocycle_discipline_intent_athlete_read" on public.mesocycle_discipline_intent
  using (EXISTS (
    select 1 from public.mesocycles ms
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
    where ms.id = mesocycle_discipline_intent.mesocycle_id and a.user_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = igual que la anterior con a.coach_id en vez de
--   a.user_id -- 3 saltos
alter policy "mesocycle_discipline_intent_coach_owner" on public.mesocycle_discipline_intent
  using (EXISTS (
    select 1 from public.mesocycles ms
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
    where ms.id = mesocycle_discipline_intent.mesocycle_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.mesocycles ms
      join public.periodizations p on p.id = ms.periodization_id
      join public.athletes a on a.id = p.athlete_id
    where ms.id = mesocycle_discipline_intent.mesocycle_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from periodizations p join
--   athletes a on a.id=p.athlete_id where
--   p.id = periodization_day_preferences.periodization_id and a.coach_id = auth.uid())
--   -- 2 saltos
alter policy "periodization_day_preferences_owner" on public.periodization_day_preferences
  using (EXISTS (
    select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_day_preferences.periodization_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
    where p.id = periodization_day_preferences.periodization_id and a.coach_id = (select auth.uid())
  ));

-- ANTES: qual/with_check = EXISTS (select 1 from periodizations p join
--   athletes a on a.id=p.athlete_id where
--   p.id = plan_warnings.periodization_id and a.coach_id = auth.uid())  -- 2 saltos
alter policy "plan_warnings_owner" on public.plan_warnings
  using (EXISTS (
    select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
    where p.id = plan_warnings.periodization_id and a.coach_id = (select auth.uid())
  ))
  with check (EXISTS (
    select 1 from public.periodizations p
      join public.athletes a on a.id = p.athlete_id
    where p.id = plan_warnings.periodization_id and a.coach_id = (select auth.uid())
  ));
