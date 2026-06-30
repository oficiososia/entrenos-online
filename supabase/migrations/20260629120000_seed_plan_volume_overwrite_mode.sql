-- Migration: seed_microcycle_plan_volume — add overwrite mode
--
-- WHY: "Rellenar foto" (foto-fill-core) now also seeds the HOURS dimension
-- (microcycle_plan_volume.planned_duration_s + planned_sessions_count) reusing
-- seedPlanVolumeCore, so the foto shows HORAS PLANEADAS, not just the zone grid.
-- The button has two modes:
--   - "fill-empty": only weeks with no plan_volume yet (never clobber coach edits)
--   - "overwrite":  regenerate every week
-- The original RPC was fill-empty ONLY (coalesce + WHERE ... IS NULL), which the
-- macro-accept seed relies on. To support overwrite WITHOUT changing the existing
-- 3-arg behaviour, we add a 4th argument `p_overwrite boolean DEFAULT false`.
-- Existing callers (acceptAiProposal, 3 args) resolve to the default → fill-empty,
-- identical to before. Only the seeded columns are written; planned_distance_m and
-- notes are always preserved (the hours engine never owns them).
--
-- We DROP the 3-arg signature first because create-or-replace cannot extend the
-- argument list in place (it would create a separate overload and make the 3-arg
-- call ambiguous). Re-granting execute is included.

drop function if exists public.seed_microcycle_plan_volume(uuid, uuid, jsonb);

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
      and a.coach_id = p_coach_id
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
      -- overwrite: take the freshly computed value unconditionally.
      -- fill-empty (default): keep any existing non-null coach value.
      planned_sessions_count = case
        when p_overwrite then excluded.planned_sessions_count
        else coalesce(t.planned_sessions_count, excluded.planned_sessions_count)
      end,
      planned_duration_s = case
        when p_overwrite then excluded.planned_duration_s
        else coalesce(t.planned_duration_s, excluded.planned_duration_s)
      end,
      updated_at = now()
    -- fill-empty only touches rows missing a seeded column; overwrite touches all.
    where p_overwrite
       or t.planned_sessions_count is null
       or t.planned_duration_s is null
    returning 1
  )
  select count(*) into v_count from upserted;

  return v_count;
end;
$$;

grant execute on function public.seed_microcycle_plan_volume(uuid, uuid, jsonb, boolean)
  to authenticated, service_role;
