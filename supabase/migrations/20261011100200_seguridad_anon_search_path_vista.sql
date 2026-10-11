-- =============================================================================
-- Lote 5 (BD) · 3/5 — Seguridad: EXECUTE de anon, search_path fijo, vista invoker
-- =============================================================================
--
-- QUÉ
--   A. Quitar EXECUTE a `anon` (y a PUBLIC, que es por donde muchas lo heredan)
--      en 24 funciones SECURITY DEFINER que solo tienen sentido CON sesión, y
--      re-conceder explícitamente a authenticated + service_role para no perder
--      nada de lo que hoy funciona con sesión. Más 2 funciones de trigger.
--   B. Fijar search_path en las 11 funciones que lo tienen mutable (advisor
--      `function_search_path_mutable`; eran 13 — auto_tag_all_blocks y
--      filter_workouts_grouped se retiran en 20261011100000).
--   C. Pasar la vista public.workout_block_audit a security_invoker y quitarle
--      todos los privilegios a anon (advisor ERROR `security_definer_view`).
--
-- POR QUÉ
--   Advisors de seguridad de Supabase (censo 2026-10-11): 38 funciones SECURITY
--   DEFINER ejecutables por anon, 13 con search_path mutable, 1 vista que se
--   salta la RLS de quien la consulta.
--
-- QUÉ SE QUEDA CON `anon` A PROPÓSITO (verificado en código, 2026-10-11)
--   - athlete_can_register(text): la llama entrenos-atleta/app/(auth)/actions.ts
--     ANTES del signUp, sin sesión.
--   - los 10 strava_webhook_*: el webhook de Strava llega sin sesión y usa la
--     clave ANON (entrenos-atleta/lib/supabase/webhook.ts — NO service_role);
--     cada función valida STRAVA_WEBHOOK_DB_SECRET vía private.assert_webhook_secret.
--     Quitarles anon ROMPERÍA el webhook.
--
-- PRUEBA DE QUE LAS DE (A) NO SE LLAMAN SIN SESIÓN (2026-10-11, ambos repos)
--   - strava_* (no webhook): entrenos-atleta las llama desde server actions y
--     rutas /api/strava/* con `createClient()` de @/lib/supabase/server (cookies
--     de sesión); el callback OAuth (/api/strava/callback) exige `requireUser`.
--     No hay crons (no hay vercel.json con crons en ninguno de los dos repos).
--   - athlete_*_push_subscription, athlete_log_assignment: lib/push/actions.ts y
--     lib/athlete/queries.ts del atleta, con sesión. Sus cuerpos exigen auth.uid().
--   - auto_match_activity_to_assignment: entrenos-online/app/api/coach/repair (con
--     sesión) y el trigger trg_auto_match_activity (SECURITY INVOKER: corre como
--     authenticated desde la app del atleta, o como postgres dentro de
--     strava_webhook_upsert_activity, que es DEFINER — en ningún caso como anon).
--   - upsert_athlete_family_progress: lib/planning/family-progress.ts (coach con
--     sesión) y scripts con service_role. Hoy anon la tiene vía PUBLIC.
--   - fn_* (helpers de RLS): solo se evalúan dentro de policies.
--   - El servidor MCP del entrenador usa MCP_SUPABASE_KEY (service_role): no le afecta.
--   - Las funciones de intervals.icu (icu_*) ya NO tenían anon.
--
-- RIESGO CONOCIDO (fn_* helpers)
--   10 policies con rol `public` (incluye anon) llaman a estos helpers:
--   adl_owner, afp_coach_select, coach_dial_overrides_owner, mesocycles_owner,
--   microcycles_owner, period_objectives_owner, periodization_day_preferences_owner,
--   periodizations_owner, plan_warnings_owner, wa_owner — y anon tiene SELECT en
--   esas tablas. Tras esta migración, una consulta ANÓNIMA a esas tablas pasa de
--   «0 filas» a «permission denied for function». Ninguna de las dos apps hace
--   esas consultas sin sesión (verificado), pero el arreglo de fondo es poner
--   esas policies `to authenticated` (queda como recomendación en el plan).
--
-- CÓMO REVERTIR
--   A. Para cada función de la lista:  grant execute on function <firma> to anon;
--      (y `to public` para las que lo tenían: upsert_athlete_family_progress,
--      auto_match_activity_to_assignment, fn_is_coach_or_admin,
--      fn_microcycle_managed_by_coach, fn_microcycle_owned_by_athlete,
--      fn_session_visible_to_athlete, fn_cam_check_anchor, rls_auto_enable).
--   B. alter function <firma> reset search_path;
--   C. alter view public.workout_block_audit set (security_invoker = false);
--      grant all on public.workout_block_audit to anon, authenticated;
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- A. EXECUTE: fuera anon/PUBLIC, dentro authenticated + service_role explícitos
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
  funcs text[] := array[
    -- app del atleta, siempre con sesión
    'public.athlete_delete_push_subscription(uuid, text)',
    'public.athlete_upsert_push_subscription(uuid, text, text, text, text)',
    'public.athlete_log_assignment(uuid, text, text, smallint, text)',
    'public.strava_disconnect()',
    'public.strava_get_tokens()',
    'public.strava_save_connection(bigint, text, text, timestamp with time zone, text)',
    'public.strava_status()',
    'public.strava_update_tokens(text, text, timestamp with time zone)',
    'public.strava_upsert_activity(bigint, timestamp with time zone, timestamp with time zone, text, text, numeric, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, boolean, boolean, boolean, numeric, numeric, numeric, numeric, boolean)',
    'public.strava_upsert_activity_details(bigint, text, integer, text, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)',
    'public.strava_upsert_athlete_meta(jsonb, jsonb, jsonb)',
    -- app del entrenador / compartidas, siempre con sesión o service_role
    'public.auto_match_activity_to_assignment(bigint)',
    'public.upsert_athlete_family_progress(uuid, uuid, smallint, boolean, uuid)',
    -- helpers de RLS
    'public.fn_assignment_managed_by_coach(uuid)',
    'public.fn_assignment_owned_by_athlete(uuid)',
    'public.fn_athlete_managed_by_coach(uuid)',
    'public.fn_is_coach_or_admin()',
    'public.fn_mesocycle_managed_by_coach(uuid)',
    'public.fn_mesocycle_owned_by_athlete(uuid)',
    'public.fn_microcycle_managed_by_coach(uuid)',
    'public.fn_microcycle_owned_by_athlete(uuid)',
    'public.fn_periodization_managed_by_coach(uuid)',
    'public.fn_periodization_owned_by_athlete(uuid)',
    'public.fn_session_visible_to_athlete(uuid)'
  ];
begin
  foreach f in array funcs loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$$;

-- Funciones de trigger / event trigger: no se pueden invocar directamente y el
-- disparo no comprueba EXECUTE; basta con quitárselo a anon/PUBLIC.
revoke execute on function public.fn_cam_check_anchor() from public, anon;
revoke execute on function public.rls_auto_enable() from public, anon;

-- ---------------------------------------------------------------------------
-- B. search_path fijo (mismo valor que el resto de funciones del proyecto)
--    Comprobado: ningún cuerpo usa objetos de `extensions` ni nombres sin
--    calificar fuera de public/pg_catalog (auth.uid() va calificado; el tipo y
--    los operadores de `vector` viven en public).
-- ---------------------------------------------------------------------------
alter function public.accept_proposal_atomic(uuid)            set search_path = public, pg_catalog;
alter function public.accept_batch_atomic(uuid)               set search_path = public, pg_catalog;
alter function public.undo_accept_proposal(uuid)              set search_path = public, pg_catalog;
alter function public.create_workout_and_assign(uuid)         set search_path = public, pg_catalog;
alter function public.trg_auto_match_activity()               set search_path = public, pg_catalog;
alter function public.set_updated_at()                        set search_path = public, pg_catalog;
alter function public.get_blocks_with_all_tags(text[])        set search_path = public, pg_catalog;
alter function public.filter_workouts(text[], text[], text[], integer[], text, integer, integer)
                                                              set search_path = public, pg_catalog;
alter function public.fn_injury_restriction_code_valid(text)  set search_path = public, pg_catalog;
alter function public.fn_injury_restrictions_valid(text[])    set search_path = public, pg_catalog;
alter function public.match_knowledge_chunks(vector, double precision, integer, text, text, text)
                                                              set search_path = public, pg_catalog;

-- ---------------------------------------------------------------------------
-- C. Vista de auditoría del catálogo: que respete la RLS de quien la lee
--    Su único lector es lib/library/fetch-empty-blocks.ts (página
--    /library/admin/regenerate), con el cliente de sesión del entrenador
--    (authenticated). Las 5 tablas que une (workout_blocks, disciplines, zones,
--    athlete_levels, objectives) tienen policy SELECT `using (true)` para
--    authenticated, así que el resultado para el entrenador no cambia.
-- ---------------------------------------------------------------------------
alter view public.workout_block_audit set (security_invoker = true);
revoke all on public.workout_block_audit from anon;
revoke insert, update, delete, truncate, references, trigger on public.workout_block_audit from authenticated;
grant select on public.workout_block_audit to authenticated;

commit;
