-- Stored procedures for the AI orchestrator (D4.3 Task F).
-- These functions wrap the three DB write operations used by the orchestrator
-- pipelines (macro, meso, micro) in single atomic transactions.
-- All three are SECURITY DEFINER so the coach ownership check runs with
-- elevated privileges, preventing RLS from short-circuiting the JOIN chain.

-- ---------------------------------------------------------------------------
-- 1. orchestrate_macro_commit
-- ---------------------------------------------------------------------------
-- Creates a periodization + N mesocycles in one transaction.
-- Returns: { periodization_id: uuid, mesocycle_ids: uuid[] }
--
-- p_mesocycles items must have:
--   phase_id      integer  (FK → training_phases.id)
--   start_date    date
--   end_date      date
--   order_index   integer
--   loading_pattern text (optional — stored in mesocycles.loading_pattern)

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
    where id = p_athlete_id and coach_id = p_coach_id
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

-- ---------------------------------------------------------------------------
-- 2. orchestrate_meso_commit
-- ---------------------------------------------------------------------------
-- Creates N microcycles for an existing mesocycle in one transaction.
-- Returns: { microcycle_ids: uuid[] }
--
-- p_microcycles items must have:
--   week_start       date
--   microcycle_type  text  (CARGA | IMPACTO | REC)
--   target_tss       numeric (optional)
--   notes            text   (optional)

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
    where m.id = p_mesocycle_id and a.coach_id = p_coach_id
  ) into v_owner;

  if not v_owner then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- Insert microcycles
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

-- ---------------------------------------------------------------------------
-- 3. orchestrate_micro_commit
-- ---------------------------------------------------------------------------
-- Creates workout_assignments for an existing microcycle in one transaction.
-- Guard: raises P0002 if the microcycle already has assignments.
-- Returns: { assignment_ids: uuid[] }
--
-- p_assignments items must have:
--   scheduled_date  date
--   workout_id      integer
--   (planned_tss is intentionally omitted — no such column in workout_assignments)

create or replace function public.orchestrate_micro_commit(
  p_coach_id       uuid,
  p_microcycle_id  uuid,
  p_assignments    jsonb   -- [{scheduled_date, workout_id}]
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
    where mc.id = p_microcycle_id and a.coach_id = p_coach_id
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

  -- Insert assignments
  for v_assignment in select * from jsonb_array_elements(p_assignments)
  loop
    insert into public.workout_assignments (
      microcycle_id, scheduled_date, workout_id, status
    )
    values (
      p_microcycle_id,
      (v_assignment->>'scheduled_date')::date,
      (v_assignment->>'workout_id')::integer,
      'planned'
    )
    returning id into v_a_id;
    v_a_ids := v_a_ids || v_a_id;
  end loop;

  return jsonb_build_object('assignment_ids', to_jsonb(v_a_ids));
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

grant execute on function public.orchestrate_macro_commit(uuid, uuid, text, date, date, jsonb) to authenticated;
grant execute on function public.orchestrate_meso_commit(uuid, uuid, jsonb) to authenticated;
grant execute on function public.orchestrate_micro_commit(uuid, uuid, jsonb) to authenticated;
