-- ============================================================================
-- SEGURIDAD: escritura no autorizada via orchestrate_*/seed_microcycle_plan_volume
-- ============================================================================
--
-- HALLAZGO (preexistente, detectado el 2026-08-10 revisando db-helpers.ts tras
-- 20260810110100_patch_micro_commit_manual_override.sql):
--
--   orchestrate_macro_commit, orchestrate_macro_materialize, orchestrate_meso_commit,
--   orchestrate_micro_commit y seed_microcycle_plan_volume son SECURITY DEFINER,
--   PostgREST las expone como RPC, y su chequeo de propiedad comparaba
--   `athletes.coach_id` contra el parametro `p_coach_id` QUE MANDA EL LLAMANTE
--   -- nunca contra `auth.uid()`. Cualquiera que conociera la firma del RPC y
--   el UUID de un coach podia pasar ese coach_id ajeno y escribir en sus
--   periodizaciones / mesociclos / microciclos / workout_assignments /
--   microcycle_plan_volume. Ademas, ninguna de las cinco tenia un
--   `revoke ... from public/anon` -- las cinco eran ejecutables por `anon`, es
--   decir, sin ni siquiera una sesion autenticada.
--
-- ALCANCE (barrido completo hecho ANTES de tocar nada, via pg_proc +
-- aclexplode(proacl) contra la base remota, no solo grep de migraciones locales
-- -- el repo tiene drift documentado con prod): de TODAS las funciones public.*
-- con prosecdef=true y EXECUTE alcanzable por anon/authenticated, exactamente
-- estas cinco reciben un identificador de propietario (`p_coach_id`) como
-- PARAMETRO y lo usan tal cual en el chequeo de propiedad. El resto de
-- funciones que reciben un id "ajeno" (athlete_post_message, athlete_propose_threshold,
-- athlete_mark_thread_read, athlete_upsert_push_subscription,
-- athlete_delete_push_subscription, upsert_athlete_family_progress...) YA
-- derivan la identidad de auth.uid()/auth.role() correctamente -- ese es
-- justamente el patron que este fichero extiende a las cinco que faltaban.
--
-- PRUEBA (reproducida en la sesion que escribe esta migracion; transacciones
-- con ROLLBACK, nada quedo escrito): impersonando al unico usuario no-coach
-- del sistema (`set_config('request.jwt.claims', json_build_object('sub',
-- '66e04315-a1e2-41f8-aad7-05f8fadc003b','role','authenticated'), true)` +
-- `set local role authenticated`; ese uuid es el atleta del propio coach, sin
-- ningun permiso de escritura sobre su plan por diseno de la app) y llamando a
--   select public.orchestrate_micro_commit(
--     '9388b85d-83e4-49c9-8627-af64c789cb37'::uuid,  -- coach_id REAL, ajeno al llamante
--     '<microciclo real de ese coach, 0 asignaciones>'::uuid,
--     '[{"scheduled_date":"...","workout_id":85,"planned_tss":777}]'::jsonb
--   );
-- el INSERT en workout_assignments se completo (confirmado leyendo la fila
-- dentro de la misma transaccion, con auth.uid() logueado junto a ella para
-- probar que NO era el coach: impersonated_is_the_coach_should_be_false=false).
--
-- ARREGLO: fn_trusted_coach_id(p_coach_id) centraliza la decision en un solo
-- sitio en vez de cinco copias del mismo `case when`:
--   - service_role (scripts/eval/build-plans.ts, scripts/eval/integration.ts,
--     scripts/eval/run.ts -- los tres llaman a estos RPCs con
--     SUPABASE_SERVICE_ROLE_KEY, confirmado por grep antes de tocar nada, ver
--     lib/supabase/no-service-role-in-runtime.test.ts que documenta por que esa
--     clave SOLO puede vivir en scripts/): se confia en p_coach_id tal cual.
--     service_role ya salta TODA la RLS del sistema; negarle esto no anade
--     seguridad y ROMPERIA los tres scripts (auth.uid() es NULL bajo
--     service_role al no haber sesion de usuario -- comparar contra NULL
--     fallaria siempre).
--   - Cualquier otro llamante (authenticated, anon): p_coach_id se IGNORA para
--     autorizar. Se usa auth.uid(), la identidad real de la sesion. Camino
--     legitimo intacto: acceptAiProposal/editAndAcceptAiProposal
--     (app/(app)/periodization/[id]/ai-proposal-actions.ts) obtienen
--     `const { id: coachId } = await requireUser()` y mandan ESE id como
--     p_coach_id -- coincide con auth.uid() porque es el mismo valor, asi que
--     el comportamiento no cambia una vez auth.uid() sustituye a p_coach_id.
--     Para un atacante que manda el coach_id de otro, el chequeo pasa a
--     comparar contra SU PROPIO auth.uid() -- deja de coincidir -> forbidden
--     (P0001), igual que si intentara tocar un recurso que no es suyo.
--
-- Defensa en profundidad, no solo el chequeo interno: se revoca EXECUTE de
-- `public` y `anon` en las cinco funciones (nunca se habia hecho) y se concede
-- explicitamente solo a `authenticated, service_role`. Ninguna de las cinco
-- tiene motivo legitimo para `anon` -- son RPCs de escritura invocadas
-- directamente desde una server action con sesion de coach o desde
-- service_role, nunca desde una policy RLS (a diferencia de los helpers
-- fn_*_managed_by_coach de 20260810100000, donde `anon` SI hace falta porque
-- politicas `to public` los evaluan).
--
-- NO relacionado, NO tocado aqui (patron distinto, reportado aparte):
--   auto_match_activity_to_assignment(p_activity_id) no recibe un identificador
--   de PROPIETARIO como parametro -- p_activity_id es el recurso objetivo, no
--   una identidad reclamada -- y no comprueba auth.uid() en absoluto. Impacto
--   acotado (solo reasigna matched_assignment_id dentro del mismo atleta dueno
--   de esa actividad Strava; nunca escribe en el plan de otro atleta/coach),
--   pero es una autorizacion AUSENTE, no sustituida por un parametro -- forma
--   distinta de bug, merece su propia revision y no se mezcla en este fix.
--
-- ============================================================================
-- Helper: identidad de coach en la que confian los RPCs de orquestacion
-- ============================================================================
-- No necesita SECURITY DEFINER: auth.role()/auth.uid() son STABLE y legibles
-- por cualquier rol (leen GUCs de sesion, no tablas), asi que no hay RLS que
-- saltar aqui. search_path fijado igualmente por higiene, aunque las llamadas
-- a auth.* van cualificadas con schema y no dependen de el.

create or replace function public.fn_trusted_coach_id(p_coach_id uuid)
returns uuid
language sql
stable
set search_path = public
as $$
  select case
    when auth.role() = 'service_role' then p_coach_id
    else auth.uid()
  end;
$$;

comment on function public.fn_trusted_coach_id(uuid) is
  'Identidad de coach en la que confian los RPCs de orquestacion (orchestrate_macro_commit, orchestrate_macro_materialize, orchestrate_meso_commit, orchestrate_micro_commit, seed_microcycle_plan_volume) para su chequeo de propiedad. Bajo service_role (scripts/eval/*, sin sesion de usuario) confia en p_coach_id tal cual -- service_role ya salta TODA la RLS del sistema. Bajo cualquier otro rol (authenticated, anon), p_coach_id se IGNORA y se usa auth.uid(), la identidad real de la sesion. Cierra el agujero (2026-08-10) por el que un p_coach_id ajeno pasaba el chequeo de propiedad sin relacion alguna con el llamante real: ver el docblock de la migracion 20260810160000_fix_orchestrate_rpcs_unauthorized_coach_id.sql para la prueba reproducida.';

revoke execute on function public.fn_trusted_coach_id(uuid) from public, anon;
grant execute on function public.fn_trusted_coach_id(uuid) to authenticated, service_role;


-- ============================================================================
-- 1. orchestrate_macro_commit
-- ============================================================================
-- Unico cambio de logica: `coach_id = p_coach_id` -> `coach_id = public.fn_trusted_coach_id(p_coach_id)`.
-- Resto del cuerpo IDENTICO al vigente (20260611120000_orchestrate_procs.sql).

create or replace function public.orchestrate_macro_commit(
  p_coach_id        uuid,
  p_athlete_id      uuid,
  p_name            text,
  p_start_date      date,
  p_end_date        date,
  p_mesocycles      jsonb   -- [{phase_id, start_date, end_date, order_index, loading_pattern}]
)
returns jsonb                -- {periodization_id, mesocycle_ids}
language plpgsql
security definer
set search_path = public
as $$
declare
  v_athlete_owner bool;
  v_perio_id      uuid;
  v_meso_ids      uuid[] := '{}';
  v_meso          jsonb;
  v_meso_id       uuid;
begin
  -- Ownership check
  select exists (
    select 1 from public.athletes
    where id = p_athlete_id and coach_id = public.fn_trusted_coach_id(p_coach_id)
  ) into v_athlete_owner;

  if not v_athlete_owner then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- Insert periodization
  insert into public.periodizations (athlete_id, name, start_date, end_date)
  values (p_athlete_id, p_name, p_start_date, p_end_date)
  returning id into v_perio_id;

  -- Insert mesocycles
  for v_meso in select * from jsonb_array_elements(p_mesocycles)
  loop
    insert into public.mesocycles (
      periodization_id, phase_id, start_date, end_date, order_index, loading_pattern
    )
    values (
      v_perio_id,
      (v_meso->>'phase_id')::integer,
      (v_meso->>'start_date')::date,
      (v_meso->>'end_date')::date,
      (v_meso->>'order_index')::integer,
      v_meso->>'loading_pattern'
    )
    returning id into v_meso_id;
    v_meso_ids := v_meso_ids || v_meso_id;
  end loop;

  return jsonb_build_object(
    'periodization_id', v_perio_id,
    'mesocycle_ids',    to_jsonb(v_meso_ids)
  );
end;
$$;


-- ============================================================================
-- 2. orchestrate_macro_materialize
-- ============================================================================
-- Unico cambio de logica: `a.coach_id = p_coach_id` -> `a.coach_id = public.fn_trusted_coach_id(p_coach_id)`.
-- Resto del cuerpo IDENTICO al vigente (incluye el seeding de microciclos +
-- zone targets que 20260613140000_macro_materialize_rpc.sql no tenia todavia).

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
-- 3. orchestrate_meso_commit
-- ============================================================================
-- Unico cambio de logica: `a.coach_id = p_coach_id` -> `a.coach_id = public.fn_trusted_coach_id(p_coach_id)`.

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
  v_owner          bool;
  v_micro_ids      uuid[] := '{}';
  v_micro          jsonb;
  v_micro_id       uuid;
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
-- 4. orchestrate_micro_commit -- EL HALLAZGO ORIGINAL de esta investigacion
-- ============================================================================
-- Unico cambio de logica: `a.coach_id = p_coach_id` -> `a.coach_id = public.fn_trusted_coach_id(p_coach_id)`.
-- Resto del cuerpo IDENTICO al vigente, incluido is_manual_override=true de
-- 20260810110100_patch_micro_commit_manual_override.sql (no se toca esa parte).

create or replace function public.orchestrate_micro_commit(
  p_coach_id       uuid,
  p_microcycle_id  uuid,
  p_assignments    jsonb   -- [{scheduled_date, workout_id, planned_tss}]
)
returns jsonb               -- {assignment_ids}
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner       bool;
  v_a_ids       uuid[] := '{}';
  v_assignment  jsonb;
  v_a_id        uuid;
begin
  -- Ownership check: microcycle → mesocycle → periodization → athlete → coach
  select exists (
    select 1
    from public.microcycles mc
    join public.mesocycles m    on m.id  = mc.mesocycle_id
    join public.periodizations p on p.id = m.periodization_id
    join public.athletes a      on a.id  = p.athlete_id
    where mc.id = p_microcycle_id and a.coach_id = public.fn_trusted_coach_id(p_coach_id)
  ) into v_owner;

  if not v_owner then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- Guard: no existing assignments for this microcycle
  if exists (
    select 1 from public.workout_assignments
    where microcycle_id = p_microcycle_id
  ) then
    raise exception 'assignments_exist' using errcode = 'P0002';
  end if;

  -- Insert assignments. is_manual_override=true: this content was proposed
  -- by the AI orchestrator and the coach just explicitly ACCEPTED it in the
  -- wizard -- it is authored/approved, not something the engine can silently
  -- regenerate (see 20260810110100_patch_micro_commit_manual_override.sql).
  for v_assignment in select * from jsonb_array_elements(p_assignments)
  loop
    insert into public.workout_assignments (
      microcycle_id, scheduled_date, workout_id, planned_tss, status, is_manual_override
    )
    values (
      p_microcycle_id,
      (v_assignment->>'scheduled_date')::date,
      (v_assignment->>'workout_id')::integer,
      (v_assignment->>'planned_tss')::numeric,
      'planned',
      true
    )
    returning id into v_a_id;
    v_a_ids := v_a_ids || v_a_id;
  end loop;

  return jsonb_build_object('assignment_ids', to_jsonb(v_a_ids));
end;
$$;


-- ============================================================================
-- 5. seed_microcycle_plan_volume
-- ============================================================================
-- Unico cambio de logica: `a.coach_id = p_coach_id` -> `a.coach_id = public.fn_trusted_coach_id(p_coach_id)`.
-- Resto del cuerpo IDENTICO al vigente (incluida la logica de overwrite/manual
-- override de 20260629120000_seed_plan_volume_overwrite_mode.sql).

create or replace function public.seed_microcycle_plan_volume(
  p_periodization_id uuid,
  p_coach_id         uuid,
  p_rows             jsonb,
  p_overwrite        boolean default false
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coach_owns bool;
  v_count      integer := 0;
begin
  -- Ownership check: coach must own the athlete who owns the periodization.
  select exists (
    select 1
    from public.periodizations per
    join public.athletes a on a.id = per.athlete_id
    where per.id = p_periodization_id
      and a.coach_id = public.fn_trusted_coach_id(p_coach_id)
  ) into v_coach_owns;

  if not v_coach_owns then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  with incoming as (
    select
      (r->>'microcycle_id')::uuid                       as microcycle_id,
      (r->>'discipline_id')::integer                    as discipline_id,
      nullif(r->>'planned_sessions_count', '')::integer as planned_sessions_count,
      nullif(r->>'planned_duration_s', '')::integer     as planned_duration_s
    from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as r
  ),
  valid as (
    -- Only microcycles that belong to this periodization.
    select i.*
    from incoming i
    join public.microcycles mc on mc.id = i.microcycle_id
    join public.mesocycles ms  on ms.id = mc.mesocycle_id
    where ms.periodization_id = p_periodization_id
  ),
  upserted as (
    insert into public.microcycle_plan_volume as t (
      microcycle_id, discipline_id,
      planned_sessions_count, planned_duration_s, updated_at
    )
    select microcycle_id, discipline_id,
           planned_sessions_count, planned_duration_s, now()
    from valid
    on conflict (microcycle_id, discipline_id) do update set
      planned_sessions_count = case
        when t.is_manual_override then t.planned_sessions_count
        when p_overwrite then excluded.planned_sessions_count
        else coalesce(t.planned_sessions_count, excluded.planned_sessions_count)
      end,
      planned_duration_s = case
        when t.is_manual_override then t.planned_duration_s
        when p_overwrite then excluded.planned_duration_s
        else coalesce(t.planned_duration_s, excluded.planned_duration_s)
      end,
      updated_at = case when t.is_manual_override then t.updated_at else now() end
    where not t.is_manual_override
      and (
        p_overwrite
        or t.planned_sessions_count is null
        or t.planned_duration_s is null
      )
    returning 1
  )
  select count(*) into v_count from upserted;

  return v_count;
end;
$$;


-- ============================================================================
-- Comentarios (documentan el fix in-place, mismo criterio que el resto del repo)
-- ============================================================================

comment on function public.orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb) is
  'Crea una periodizacion + N mesociclos. SECURITY DEFINER. Ownership check via fn_trusted_coach_id(p_coach_id): autoriza auth.uid() del llamante (p_coach_id se IGNORA salvo bajo service_role, donde se confia en el). Corregido 2026-08-10 (20260810160000): antes comparaba coach_id = p_coach_id sin verificar contra la sesion -- cualquiera podia pasar el coach_id de otro y escribir en su nombre.';

comment on function public.orchestrate_macro_materialize(uuid, uuid) is
  'Materializa mesociclos propuestos por IA dentro de una periodizacion existente (borra y reemplaza). SECURITY DEFINER. Ownership check via fn_trusted_coach_id(p_coach_id) -- ver comentario de orchestrate_macro_commit. Corregido 2026-08-10 (20260810160000), mismo hallazgo y mismo arreglo.';

comment on function public.orchestrate_meso_commit(uuid, uuid, jsonb) is
  'Crea/reemplaza microciclos de un mesociclo. SECURITY DEFINER. Ownership check via fn_trusted_coach_id(p_coach_id) -- ver comentario de orchestrate_macro_commit. Corregido 2026-08-10 (20260810160000), mismo hallazgo y mismo arreglo.';

comment on function public.orchestrate_micro_commit(uuid, uuid, jsonb) is
  'Crea workout_assignments de un microciclo (commit de una propuesta de IA aceptada por el coach). SECURITY DEFINER. Ownership check via fn_trusted_coach_id(p_coach_id) -- ver comentario de orchestrate_macro_commit. Corregido 2026-08-10 (20260810160000): agujero de escritura no autorizada CONFIRMADO (impersonacion + rollback) y cerrado.';

comment on function public.seed_microcycle_plan_volume(uuid, uuid, jsonb, boolean) is
  'Fill-empty/overwrite upsert de sesiones y horas planificadas por microciclo+disciplina. SECURITY DEFINER. Ownership check via fn_trusted_coach_id(p_coach_id) -- ver comentario de orchestrate_macro_commit. Corregido 2026-08-10 (20260810160000), mismo hallazgo y mismo arreglo.';


-- ============================================================================
-- Grants: revoca public/anon (nunca se habia hecho -> anon podia ejecutar las
-- cinco sin sesion) y concede explicitamente solo authenticated + service_role.
-- ============================================================================
-- Ninguna de las cinco tiene motivo legitimo para `anon`: son RPCs de escritura
-- invocadas desde una server action con sesion de coach (acceptAiProposal /
-- editAndAcceptAiProposal, app/(app)/periodization/[id]/ai-proposal-actions.ts)
-- o desde scripts/eval/* con service_role -- nunca desde una policy RLS, asi
-- que no aplica la razon que en 20260810100000 SI justifico dejar `anon` en
-- fn_athlete_managed_by_coach / fn_periodization_managed_by_coach / fn_mesocycle_managed_by_coach.

revoke execute on function public.orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb) from public, anon;
revoke execute on function public.orchestrate_macro_materialize(uuid, uuid) from public, anon;
revoke execute on function public.orchestrate_meso_commit(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.orchestrate_micro_commit(uuid, uuid, jsonb) from public, anon;
revoke execute on function public.seed_microcycle_plan_volume(uuid, uuid, jsonb, boolean) from public, anon;

grant execute on function public.orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb) to authenticated, service_role;
grant execute on function public.orchestrate_macro_materialize(uuid, uuid) to authenticated, service_role;
grant execute on function public.orchestrate_meso_commit(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.orchestrate_micro_commit(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.seed_microcycle_plan_volume(uuid, uuid, jsonb, boolean) to authenticated, service_role;


-- ============================================================================
-- VERIFICACION -- ejecutar TODO esto tras aplicar (todo en transacciones con
-- rollback salvo la migracion en si). Si el §B (negativa) NO falla, o si el §C
-- (positiva) SI falla, REVERTIR y no dejar esto en produccion.
-- ============================================================================
--
-- §A -- estructural: las cinco funciones + el helper deben tener prosecdef/
-- provolatile correctos y su ACL debe ser SOLO authenticated + service_role.
--
--   select p.proname, p.prosecdef, p.provolatile,
--          (select array_agg(r.rolname order by r.rolname)
--             from aclexplode(p.proacl) x join pg_roles r on r.oid = x.grantee
--            where x.privilege_type = 'EXECUTE') as puede_ejecutar
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public'
--     and p.proname in ('orchestrate_macro_commit','orchestrate_macro_materialize',
--                        'orchestrate_meso_commit','orchestrate_micro_commit',
--                        'seed_microcycle_plan_volume','fn_trusted_coach_id')
--   order by 1;
--   -- ESPERADO: puede_ejecutar = {authenticated,service_role} en las 6, sin anon.
--
-- §B -- NEGATIVA: repetir el ataque original. Debe fallar con P0001/'forbidden'.
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','66e04315-a1e2-41f8-aad7-05f8fadc003b','role','authenticated')::text, true);
--     set local role authenticated;
--     select public.orchestrate_micro_commit(
--       '9388b85d-83e4-49c9-8627-af64c789cb37'::uuid,
--       '<un microciclo real de ese coach con 0 asignaciones>'::uuid,
--       '[{"scheduled_date":"2027-01-01","workout_id":85,"planned_tss":1}]'::jsonb
--     );
--   rollback;
--   -- ESPERADO: ERROR P0001 forbidden. NO debe insertar nada.
--
-- §C -- POSITIVA: el coach real, con su propio auth.uid(), sigue pudiendo
-- aceptar una propuesta de IA (el camino real de acceptAiProposal).
--
--   begin;
--     select set_config('request.jwt.claims',
--            json_build_object('sub','9388b85d-83e4-49c9-8627-af64c789cb37','role','authenticated')::text, true);
--     set local role authenticated;
--     select public.orchestrate_micro_commit(
--       '9388b85d-83e4-49c9-8627-af64c789cb37'::uuid,   -- su propio id, como manda requireUser()
--       '<un microciclo SUYO con 0 asignaciones>'::uuid,
--       '[{"scheduled_date":"2027-01-01","workout_id":85,"planned_tss":1}]'::jsonb
--     );
--   rollback;
--   -- ESPERADO: éxito, jsonb con assignment_ids. Si esto falla, REVERTIR.
--
-- §D -- SERVICE ROLE: scripts/eval/* siguen funcionando (auth.uid() es NULL
-- bajo service_role; fn_trusted_coach_id debe caer al p_coach_id explicito).
--
--   set local role service_role;
--   select public.fn_trusted_coach_id('9388b85d-83e4-49c9-8627-af64c789cb37'::uuid);
--   -- ESPERADO: devuelve el mismo uuid (no NULL).
--
-- §E -- anon ya no puede ni entrar a la funcion (permission denied, no P0001):
--
--   begin;
--     select set_config('request.jwt.claims', '', true);
--     set local role anon;
--     select public.orchestrate_micro_commit('9388b85d-83e4-49c9-8627-af64c789cb37'::uuid, gen_random_uuid(), '[]'::jsonb);
--   rollback;
--   -- ESPERADO: ERROR 42501 permission denied for function orchestrate_micro_commit.
