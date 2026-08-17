-- Patch orchestrate_micro_commit: mark committed assignments as manual
-- override.
--
-- WHY: a micro-commit is the coach ACCEPTING an AI plan proposal from the
-- chat/plan wizard (components/periodization/ai-phase-wizard.tsx ->
-- acceptAiProposal -> callMicroCommit, lib/orchestrator/db-helpers.ts:199).
-- Before this patch the RPC wrote EXACTLY
-- `{microcycle_id, scheduled_date, workout_id, planned_tss, status}` -- byte
-- for byte indistinguishable from what the engine writes
-- (isEngineSeededAssignment, lib/periodization/assign-catalog-workouts.ts),
-- so "Rellenar foto" / "Regenerar" could silently erase content the coach
-- had just approved. This was gap #2 named in
-- supabase/migrations/20260810110000_workout_assignments_manual_override.sql
-- (see that migration's docblock for the full story and the backfill that
-- protects everything committed BEFORE this patch).
--
-- Same function otherwise, unchanged ownership check and guard against
-- double-commit into a non-empty microcycle.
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

  -- Insert assignments. is_manual_override=true: this content was proposed
  -- by the AI orchestrator and the coach just explicitly ACCEPTED it in the
  -- wizard -- it is authored/approved, not something the engine can silently
  -- regenerate (see WHY above).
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

-- Re-grant (idempotent)
grant execute on function public.orchestrate_micro_commit(uuid, uuid, jsonb) to authenticated;
