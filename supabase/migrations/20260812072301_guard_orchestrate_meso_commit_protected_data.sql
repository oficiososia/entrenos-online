-- ============================================================================
-- GUARDA ANTI-BORRADO: orchestrate_meso_commit / orchestrate_macro_materialize
-- no pueden llevarse por delante datos con rastro humano.
-- ============================================================================
--
-- HALLAZGO (engram: motor/mesociclos-adaptativos-por-respuesta, 2026-08-12):
-- `orchestrate_meso_commit` hace `delete from public.microcycles where
-- mesocycle_id = p_mesocycle_id` SIN mirar el estado de esos microciclos, y
-- `workout_assignments.microcycle_id` es ON DELETE CASCADE (confirmado en
-- information_schema) -- igual que microcycle_tests, microcycle_zone_targets,
-- microcycle_plan_volume, microcycle_zone_distribution y
-- strength_session_items (cascada de otro salto). Recomprometer un mesociclo
-- -- exactamente lo que haría el futuro motor adaptativo al recalcular las
-- próximas semanas según la respuesta del atleta -- borraría en cascada y en
-- silencio: status, actual_tss, athlete_rpe, athlete_feeling,
-- athlete_feedback, completed_at, is_manual_override y los tests del
-- microciclo.
--
-- Hoy (2026-08-12) es inofensivo: 0 de 51 sesiones con status != 'planned' en
-- toda la base, el plan real empieza el 24 de agosto. Deja de serlo en cuanto
-- el primer atleta registre un RPE -- cerrarlo ahora es gratis, después no.
--
-- ── ALCANCE: qué más borra microciclos/asignaciones sin mirar el estado ────
-- (barrido completo hecho ANTES de tocar nada -- grep de
-- "delete from public.(microcycles|workout_assignments|mesocycles)" en
-- supabase/migrations/, más pg_proc/pg_get_functiondef contra la base viva
-- para descartar drift con el repo, más grep de `.delete()` en lib/ y app/)
--
--   1. orchestrate_meso_commit -- el hallazgo original. Cerrado abajo.
--   2. orchestrate_macro_materialize -- MISMO patrón, blast radius MAYOR:
--      `delete from public.mesocycles where periodization_id = …` se lleva
--      TODOS los mesociclos de la periodización (no solo uno), y por tanto
--      TODOS sus microciclos y asignaciones. Vive en el MISMO fichero que el
--      hallazgo original (20260810160000_fix_orchestrate_rpcs_unauthorized_
--      coach_id.sql) y lo llama `acceptAiProposal` (modo "macro",
--      ai-proposal-actions.ts:158) sin ninguna comprobación de estado a nivel
--      SQL -- solo hay un conteo a nivel app (mesoCount/assignmentCount,
--      ai-proposal-actions.ts:116-152) que pide confirmación al coach, pero
--      NO distingue "hay estructura" de "hay datos irreemplazables", y el
--      coach puede confirmar sin saberlo. Cerrada aquí también, con la MISMA
--      guarda.
--   3. undo_accept_proposal (20260526230000_proposal_actions_rpcs.sql) --
--      borra UN workout_assignment por id sin mirar su estado, pero es la
--      fila que la PROPIA función acaba de crear segundos antes
--      (accept_proposal_atomic/accept_batch_atomic) y exige
--      `decided_at > now() - 60s`: ventana de deshacer sobre su propia
--      escritura recién hecha, no un recompromiso de estructura ajena.
--      Riesgo de una clase distinta (una fila, con como mucho 60s de vida,
--      de un sistema de propuestas más antiguo que ni siquiera es el que usa
--      este flujo) -- documentado aquí, NO cerrado: si el criterio cambia,
--      que sea una decisión aparte, no un efecto colateral de esta guarda.
--   4. materializeComposedMesocycle (lib/periodization/materialize-composed-
--      mesocycle.ts:304,315) -- su `mesocycles.delete().eq("id", mesocycleId)`
--      es un rollback best-effort de un mesociclo que ESTA MISMA llamada
--      acaba de INSERTAR segundos antes, si crear sus microciclos falla.
--      orchestrate_meso_commit es atómico (una llamada a función = una
--      transacción; si el loop lanza a media vuelta, Postgres deshace TODO
--      el cuerpo) -- ese mesociclo no puede tener microciclos con datos
--      reales en ese punto. No aplica esta guarda; no se toca.
--
-- ── DECISIÓN: ABORTAR (no "preservar y mezclar") ────────────────────────────
-- orchestrate_meso_commit / orchestrate_macro_materialize REEMPLAZAN el
-- bloque de semanas ENTERO desde una lista nueva sin identidad semana-a-semana
-- (el array de microciclos propuesto no referencia microcycle_id viejos, solo
-- week_start/type/target_tss). "Preservar" las semanas tocadas mientras se
-- insertan las nuevas dejaría el mesociclo con semanas viejas Y nuevas
-- solapadas -- una estructura rota, peor que negarse a actuar. Mismo criterio
-- que YA usa `orchestrate_micro_commit` en este mismo fichero (P0002
-- assignments_exist, ver 20260611120000_orchestrate_procs.sql): ante un
-- conflicto de estructura irreconciliable, abortar con una excepción clara en
-- vez de adivinar un merge.
--
-- Encaja además con el diseño YA ESCRITO del motor adaptativo (engram
-- motor/mesociclos-adaptativos-por-respuesta, fase 3, sin implementar
-- todavía): adapta SOLO el PRÓXIMO mesociclo, nunca "el bloque en curso". Si
-- esta guarda llega a saltar en el uso real de ese motor, es la señal de que
-- algo intentó recomprometer un bloque que no debía tocar -- abortar ahí es
-- correcto, no un obstáculo.
--
-- Contrapartida reconocida (abortar > preservar, "puede dejar al entrenador
-- atascado sin saber por qué"): por eso el mensaje de la excepción lleva el
-- CUÁNTOS ("N microciclo(s) tienen…"), no un genérico "forbidden" -- y
-- `lib/orchestrator/db-helpers.ts` lo mapea a un OrchestrateError(409,
-- "ProtectedDataExists") distinto de "Forbidden"/"AssignmentsExist", para que
-- quien lo capture pueda mostrar un mensaje que explique el motivo real.
--
-- ── HELPER COMPARTIDO ────────────────────────────────────────────────────
-- Las dos RPCs necesitan la MISMA pregunta a distinta escala (un mesociclo
-- vs. todos los de una periodización): "de este conjunto de microciclos,
-- ¿cuáles tienen rastro humano?". Un solo sitio con el inventario de columnas
-- evita dos copias que puedan divergir con el tiempo.
--
-- Inventario de "rastro humano" (mismo espíritu que `isEngineSeededAssignment`
-- en lib/periodization/assign-catalog-workouts.ts: ante la duda, protege):
--   - workout_assignments: status != 'planned' (el atleta o el coach ya
--     interactuó), athlete_rpe / athlete_feeling / athlete_feedback (el
--     atleta escribió algo), actual_tss / completed_at (hay una sesión real
--     registrada), is_manual_override (el coach lo autoró o aceptó a mano).
--   - microcycle_tests: cualquier fila -- texto libre que el coach escribe a
--     mano (upsertMicrocycleTest, foto-actions.ts); el motor nunca escribe
--     aquí.
--   - microcycle_zone_targets.is_manual_override / microcycle_plan_volume.
--     is_manual_override: el coach editó a mano el % de zona o las
--     horas/sesiones de esa semana (popover de la Foto).
--
-- NO cubierto a propósito (fuera del alcance explícito de esta guarda):
-- `microcycles.notes` (nota libre de la semana, upsertMicrocycleNote) -- es
-- texto del coach y también lo destruye el DELETE, pero no estaba en el
-- alcance encargado y es preferible declarar la línea explícitamente en vez
-- de ampliarla en silencio. Queda anotado para una decisión aparte.
-- ============================================================================

create or replace function public.fn_protected_microcycle_ids(p_microcycle_ids uuid[])
returns uuid[]
language sql
stable
set search_path = public
as $$
  select coalesce(array_agg(distinct mc.id), '{}')
  from public.microcycles mc
  where mc.id = any(p_microcycle_ids)
    and (
      exists (
        select 1 from public.workout_assignments wa
        where wa.microcycle_id = mc.id
          and (
            wa.status <> 'planned'
            or wa.athlete_rpe is not null
            or wa.athlete_feeling is not null
            or wa.athlete_feedback is not null
            or wa.actual_tss is not null
            or wa.completed_at is not null
            or wa.is_manual_override
          )
      )
      or exists (
        select 1 from public.microcycle_tests mt where mt.microcycle_id = mc.id
      )
      or exists (
        select 1 from public.microcycle_zone_targets zt
        where zt.microcycle_id = mc.id and zt.is_manual_override
      )
      or exists (
        select 1 from public.microcycle_plan_volume pv
        where pv.microcycle_id = mc.id and pv.is_manual_override
      )
    );
$$;

comment on function public.fn_protected_microcycle_ids(uuid[]) is
  'De un conjunto de microcycle_id, devuelve los que tienen rastro humano (atleta o entrenador) que un DELETE en cascada destruiría: status/athlete_rpe/athlete_feeling/athlete_feedback/actual_tss/completed_at/is_manual_override en workout_assignments, cualquier fila en microcycle_tests, o is_manual_override en microcycle_zone_targets/microcycle_plan_volume. Usado por orchestrate_meso_commit y orchestrate_macro_materialize (20260812150000_guard_orchestrate_meso_commit_protected_data.sql) para abortar un recompromiso que se llevaría datos por delante en vez de borrarlos en silencio. No expuesta como RPC pública (revoke de public/anon abajo): solo la llaman esas dos funciones SECURITY DEFINER desde dentro.';

revoke execute on function public.fn_protected_microcycle_ids(uuid[]) from public, anon;
grant execute on function public.fn_protected_microcycle_ids(uuid[]) to authenticated, service_role;


-- ============================================================================
-- 1. orchestrate_meso_commit -- guarda insertada antes del DELETE.
-- ============================================================================
-- Resto del cuerpo IDENTICO al vigente (20260810160000_fix_orchestrate_rpcs_
-- unauthorized_coach_id.sql): ownership check via fn_trusted_coach_id ya
-- corregido, sin tocar.

create or replace function public.orchestrate_meso_commit(
  p_coach_id       uuid,
  p_mesocycle_id   uuid,
  p_microcycles    jsonb   -- [{week_start, microcycle_type, target_tss, notes}]
)
returns jsonb               -- {microcycle_ids}
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner            bool;
  v_micro_ids        uuid[] := '{}';
  v_micro            jsonb;
  v_micro_id         uuid;
  v_protected_ids    uuid[];
  v_protected_count  int;
begin
  -- Ownership check: mesocycle → periodization → athlete → coach
  select exists (
    select 1
    from public.mesocycles m
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a       on a.id = p.athlete_id
    where m.id = p_mesocycle_id and a.coach_id = public.fn_trusted_coach_id(p_coach_id)
  ) into v_owner;

  if not v_owner then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- GUARDA (20260812150000): abortar si algún microciclo de este mesociclo
  -- tiene rastro humano que el DELETE+CASCADE de abajo destruiría en
  -- silencio. Ver cabecera de la migración para el porqué de abortar en vez
  -- de preservar-y-mezclar.
  select public.fn_protected_microcycle_ids(
    array(select id from public.microcycles where mesocycle_id = p_mesocycle_id)
  ) into v_protected_ids;
  v_protected_count := coalesce(array_length(v_protected_ids, 1), 0);
  if v_protected_count > 0 then
    raise exception 'No se puede recomprometer: % microciclo(s) de este mesociclo tienen datos del atleta (estado, RPE, sensación, TSS real, completado) o ediciones manuales del entrenador que se perderían. Revísalos o bórralos a mano antes de recomprometer este mesociclo.', v_protected_count
      using errcode = 'P0006',
            detail = 'protected_microcycle_ids=' || array_to_string(v_protected_ids, ',');
  end if;

  -- Replace existing microcycles (CASCADE removes zone_targets + workout_assignments)
  delete from public.microcycles
  where mesocycle_id = p_mesocycle_id;

  -- Insert microcycles from proposal
  for v_micro in select * from jsonb_array_elements(p_microcycles)
  loop
    insert into public.microcycles (
      mesocycle_id, week_start, microcycle_type, target_tss, notes
    )
    values (
      p_mesocycle_id,
      (v_micro->>'week_start')::date,
      v_micro->>'microcycle_type',
      (v_micro->>'target_tss')::numeric,
      v_micro->>'notes'
    )
    returning id into v_micro_id;
    v_micro_ids := v_micro_ids || v_micro_id;
  end loop;

  return jsonb_build_object('microcycle_ids', to_jsonb(v_micro_ids));
end;
$$;


-- ============================================================================
-- 2. orchestrate_macro_materialize -- misma guarda, escala periodización.
-- ============================================================================
-- Resto del cuerpo IDENTICO al vigente. El seeding de microciclos/zonas tras
-- el INSERT no cambia -- la guarda solo se interpone ANTES del DELETE.

create or replace function public.orchestrate_macro_materialize(
  p_proposal_id  uuid,
  p_coach_id     uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_proposal        record;
  v_periodization   record;
  v_coach_owns      bool;
  v_meso            jsonb;
  v_meso_id         uuid;
  v_meso_ids        uuid[] := '{}';
  -- microcycle seeding
  v_meso_start      date;
  v_meso_end        date;
  v_meso_phase_id   int;
  v_week_start      date;
  v_micro_id        uuid;
  -- zone seeding
  v_phase_code      text;
  v_zt              record;
  -- guarda anti-borrado
  v_protected_ids    uuid[];
  v_protected_count  int;
begin
  -- Fetch proposal
  select id, coach_decision, periodization_id, proposed_assignments
  into v_proposal
  from public.ai_plan_proposals
  where id = p_proposal_id;

  if not found then
    raise exception 'proposal not found' using errcode = 'P0003';
  end if;

  if v_proposal.coach_decision <> 'pending' then
    raise exception 'proposal is not pending (current: %)', v_proposal.coach_decision
      using errcode = 'P0004';
  end if;

  if v_proposal.periodization_id is null then
    raise exception 'proposal has no periodization_id' using errcode = 'P0005';
  end if;

  -- Ownership check: coach must own the athlete who owns the periodization
  select exists (
    select 1
    from public.periodizations per
    join public.athletes a on a.id = per.athlete_id
    where per.id = v_proposal.periodization_id
      and a.coach_id = public.fn_trusted_coach_id(p_coach_id)
  ) into v_coach_owns;

  if not v_coach_owns then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- Fetch periodization (need methodology_id for zone seeding)
  select id, methodology_id
  into v_periodization
  from public.periodizations
  where id = v_proposal.periodization_id;

  -- GUARDA (20260812150000): abortar si algún microciclo de CUALQUIER
  -- mesociclo de esta periodización tiene rastro humano -- este DELETE se
  -- lleva TODOS los mesociclos, no solo uno. Ver cabecera de la migración.
  select public.fn_protected_microcycle_ids(
    array(
      select mc.id
      from public.microcycles mc
      join public.mesocycles ms on ms.id = mc.mesocycle_id
      where ms.periodization_id = v_proposal.periodization_id
    )
  ) into v_protected_ids;
  v_protected_count := coalesce(array_length(v_protected_ids, 1), 0);
  if v_protected_count > 0 then
    raise exception 'No se puede materializar: % microciclo(s) de esta periodización tienen datos del atleta (estado, RPE, sensación, TSS real, completado) o ediciones manuales del entrenador que se perderían. Revísalos o bórralos a mano antes de aceptar esta propuesta de macrociclo.', v_protected_count
      using errcode = 'P0006',
            detail = 'protected_microcycle_ids=' || array_to_string(v_protected_ids, ',');
  end if;

  -- Delete existing mesocycles (CASCADE removes microcycles + their children)
  delete from public.mesocycles
  where periodization_id = v_proposal.periodization_id;

  -- Insert new mesocycles + seed microcycles + seed zone targets
  for v_meso in
    select * from jsonb_array_elements(
      v_proposal.proposed_assignments->'mesocycles'
    )
  loop
    -- Insert mesocycle
    insert into public.mesocycles (
      periodization_id,
      phase_id,
      start_date,
      end_date,
      order_index,
      loading_pattern
    )
    values (
      v_proposal.periodization_id,
      (v_meso->>'phase_id')::integer,
      (v_meso->>'start_date')::date,
      (v_meso->>'end_date')::date,
      (v_meso->>'order_index')::integer,
      v_meso->>'loading_pattern'
    )
    returning id, start_date, end_date, phase_id
    into v_meso_id, v_meso_start, v_meso_end, v_meso_phase_id;

    v_meso_ids := v_meso_ids || v_meso_id;

    -- Seed microcycles: one per ISO week intersecting [start_date, end_date].
    -- ISO week starts on Monday. Walk from the Monday of start_date.
    v_week_start := v_meso_start - ((extract(dow from v_meso_start)::int + 6) % 7);

    while v_week_start <= v_meso_end loop
      insert into public.microcycles (mesocycle_id, week_start, intensity_target)
      values (v_meso_id, v_week_start, null)
      returning id into v_micro_id;

      -- Seed zone targets from methodology if available
      if v_periodization.methodology_id is not null then
        -- Map phase_id → phase code → methodology phase code
        select
          case
            when lower(tp.code) like '%pico%' or lower(tp.code) like '%peak%' or lower(tp.code) like '%pre_competi%' or lower(tp.code) like '%afilamiento%' then 'peak'
            when lower(tp.code) like '%especifico%' or lower(tp.code) like '%build%' or lower(tp.code) like '%preparatorio_especial%' or lower(tp.code) like '%specific%' then 'build'
            when lower(tp.code) like '%competi%' or lower(tp.code) like '%race%' then 'race'
            else 'base'
          end
        into v_phase_code
        from public.training_phases tp
        where tp.id = v_meso_phase_id;

        for v_zt in
          select zone_code, target_pct
          from public.methodology_zone_templates
          where methodology_id = v_periodization.methodology_id
            and phase_code = v_phase_code
        loop
          insert into public.microcycle_zone_targets (microcycle_id, zone_code, target_pct, is_manual_override)
          values (v_micro_id, v_zt.zone_code, v_zt.target_pct, false)
          on conflict (microcycle_id, zone_code) do nothing;
        end loop;
      end if;

      v_week_start := v_week_start + 7;
    end loop;

  end loop;

  -- Mark proposal accepted
  update public.ai_plan_proposals
  set
    coach_decision    = 'accepted',
    coach_decision_at = now()
  where id = p_proposal_id;

  return jsonb_build_object('mesocycle_ids', to_jsonb(v_meso_ids));
end;
$$;


-- ============================================================================
-- Comentarios (documentan el fix in-place, mismo criterio que el resto del repo)
-- ============================================================================

comment on function public.orchestrate_meso_commit(uuid, uuid, jsonb) is
  'Crea/reemplaza microciclos de un mesociclo. SECURITY DEFINER. Ownership check via fn_trusted_coach_id(p_coach_id). Corregido 2026-08-10 (20260810160000, coach_id no verificado contra la sesion). Corregido 2026-08-12 (20260812150000): abortaba con P0006 si algun microciclo tiene rastro humano (workout_assignments con status/RPE/sensacion/feedback/TSS real/completado/is_manual_override, microcycle_tests, o is_manual_override en zone_targets/plan_volume) -- antes el DELETE+CASCADE se los llevaba en silencio.';

comment on function public.orchestrate_macro_materialize(uuid, uuid) is
  'Materializa mesociclos propuestos por IA dentro de una periodizacion existente (borra y reemplaza TODOS los mesociclos de la periodizacion). SECURITY DEFINER. Ownership check via fn_trusted_coach_id(p_coach_id). Corregido 2026-08-10 (20260810160000, mismo hallazgo que orchestrate_meso_commit). Corregido 2026-08-12 (20260812150000): misma guarda P0006 que orchestrate_meso_commit, a escala de toda la periodizacion -- ver comentario de esa funcion.';


-- ============================================================================
-- VERIFICACION -- ejecutar TODO esto tras aplicar (transacciones con
-- ROLLBACK, nada queda escrito). Mismo patron que 20260810160000 §A-§E.
-- ============================================================================
--
-- §A -- estructural: fn_protected_microcycle_ids solo la pueden ejecutar
-- authenticated/service_role (nunca anon/public, para que PostgREST no la
-- exponga como RPC publica que enumera microciclos ajenos).
--
--   select p.proname,
--          (select array_agg(r.rolname order by r.rolname)
--             from aclexplode(p.proacl) x join pg_roles r on r.oid = x.grantee
--            where x.privilege_type = 'EXECUTE') as puede_ejecutar
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and p.proname = 'fn_protected_microcycle_ids';
--   -- ESPERADO: {authenticated,service_role}, sin anon.
--
-- §B -- NEGATIVA: un microciclo con athlete_rpe puesto bloquea el recommit.
--
--   begin;
--     -- (sustituir por un mesociclo/microciclo/assignment reales de prueba)
--     update public.workout_assignments set athlete_rpe = 7
--     where id = '<assignment de prueba>';
--     select public.orchestrate_meso_commit(
--       '<coach_id>'::uuid, '<mesocycle_id>'::uuid,
--       '[{"week_start":"2027-01-04","microcycle_type":"CARGA","target_tss":300}]'::jsonb
--     );
--   rollback;
--   -- ESPERADO: ERROR P0006. El microciclo original (y su athlete_rpe) NO se
--   -- toca -- la excepcion aborta la funcion entera antes del DELETE.
--
-- §C -- POSITIVA: un mesociclo sin rastro humano se recompromete igual que
-- antes (no hay regresion para el camino normal).
--
--   begin;
--     select public.orchestrate_meso_commit(
--       '<coach_id>'::uuid, '<mesocycle_id_sin_datos>'::uuid,
--       '[{"week_start":"2027-01-04","microcycle_type":"CARGA","target_tss":300}]'::jsonb
--     );
--   rollback;
--   -- ESPERADO: exito, jsonb con microcycle_ids nuevos.
--
-- (Verificacion real ejecutada en la sesion que escribe esta migracion,
-- 2026-08-12, con fixtures desechables creados y limpiados por la propia
-- sesion -- ver engram motor/guarda-borrado-microciclos para el resultado.)
