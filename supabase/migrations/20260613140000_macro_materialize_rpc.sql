-- Migration: orchestrate_macro_materialize
--
-- Materializes the proposed mesocycle structure from an ai_plan_proposals row
-- into the existing periodization (never creates a new one).
--
-- Called by acceptAiProposal (server action) when mode=macro.
--
-- Parameters:
--   p_proposal_id  uuid  — ai_plan_proposals.id to materialize
--   p_coach_id     uuid  — must own the periodization via athlete
--
-- Behaviour:
--   1. Verifies ownership (coach → athlete → periodization).
--   2. Verifies proposal is pending.
--   3. Deletes existing mesocycles on the periodization (CASCADE removes
--      microcycles and their children automatically).
--   4. Inserts new mesocycles from proposed_assignments->mesocycles.
--   5. Marks proposal coach_decision='accepted', coach_decision_at=now().
--
-- Returns: jsonb { mesocycle_ids: uuid[] }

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
  v_proposal       record;
  v_periodization  record;
  v_coach_owns     bool;
  v_meso           jsonb;
  v_meso_id        uuid;
  v_meso_ids       uuid[] := '{}';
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
      and a.coach_id = p_coach_id
  ) into v_coach_owns;

  if not v_coach_owns then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- Delete existing mesocycles (CASCADE removes microcycles + their children)
  delete from public.mesocycles
  where periodization_id = v_proposal.periodization_id;

  -- Insert new mesocycles from proposed_assignments->mesocycles
  for v_meso in
    select * from jsonb_array_elements(
      v_proposal.proposed_assignments->'mesocycles'
    )
  loop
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
    returning id into v_meso_id;

    v_meso_ids := v_meso_ids || v_meso_id;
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

grant execute on function public.orchestrate_macro_materialize(uuid, uuid) to authenticated;
