-- Migration: seed_microcycle_plan_volume RPC
--
-- Privileged (SECURITY DEFINER) fill-empty upsert of the deterministic plan
-- volume (sessions + hours) into microcycle_plan_volume, called by
-- acceptAiProposal after a macro is materialized.
--
-- Why an RPC: the seed previously ran from a coach session (role `authenticated`),
-- whose tight statement_timeout + per-row RLS were cancelling the multi-row
-- upsert (Postgres 57014) → the foto silently got 0 hours. Doing the write here
-- (function owner = postgres → bypasses RLS) is fast and, crucially, avoids
-- putting the service_role key in the app runtime. Mirrors the orchestrate_*
-- materialize/commit RPCs.
--
-- Parameters:
--   p_periodization_id uuid  — target periodization (coach must own it)
--   p_coach_id         uuid  — must own the periodization via athletes.coach_id
--   p_rows             jsonb — [{ microcycle_id, discipline_id,
--                               planned_sessions_count, planned_duration_s }]
--
-- Behaviour:
--   1. Ownership check (coach → athlete.coach_id → periodization); P0001 on fail.
--   2. Only rows whose microcycle belongs to p_periodization_id are applied
--      (guards against injected ids from another periodization).
--   3. Fill-empty: existing non-null columns are preserved (coalesce), so coach
--      edits are never clobbered; fully-populated rows are left untouched.
--
-- Returns: integer — number of rows inserted/updated.

create or replace function public.seed_microcycle_plan_volume(
  p_periodization_id uuid,
  p_coach_id         uuid,
  p_rows             jsonb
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
      planned_sessions_count = coalesce(t.planned_sessions_count, excluded.planned_sessions_count),
      planned_duration_s     = coalesce(t.planned_duration_s, excluded.planned_duration_s),
      updated_at             = now()
    where t.planned_sessions_count is null or t.planned_duration_s is null
    returning 1
  )
  select count(*) into v_count from upserted;

  return v_count;
end;
$$;

grant execute on function public.seed_microcycle_plan_volume(uuid, uuid, jsonb)
  to authenticated, service_role;
