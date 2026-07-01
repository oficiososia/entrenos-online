-- Migration: microcycle_plan_volume.is_manual_override
--
-- WHY (Fase 4, plan-implementacion.md contrato SAVED_WEEKS): la foto necesita
-- distinguir, celda a celda, "valor del motor" vs "editado a mano" vs "real
-- registrado". microcycle_zone_targets ya tiene is_manual_override (migracion
-- 20260603150000_training_methodologies.sql) para el % de zona; la dimension
-- HORAS (microcycle_plan_volume) no tenia marca equivalente, así que
-- seed_microcycle_plan_volume(overwrite=true) podia pisar en silencio una
-- edicion inline del coach (P0.1 de revision-mockup.md, aplicado a horas).
--
-- Comportamiento tras esta migracion:
--   - upsertPlanVolume (edicion inline del coach en la foto) marca
--     is_manual_override = true.
--   - seed_microcycle_plan_volume (fillFotoGridCore, "Rellenar"/"Regenerar")
--     SOLO escribe sesiones/horas en filas con is_manual_override = false,
--     incluso en modo overwrite. Las filas editadas a mano sobreviven al
--     recalculo automatico.
--   - El valor por defecto es false: filas sembradas por el motor (accept del
--     macro, "Rellenar foto") nunca se marcan como override.

alter table public.microcycle_plan_volume
  add column if not exists is_manual_override boolean not null default false;

comment on column public.microcycle_plan_volume.is_manual_override is
  'true cuando el coach edito esta celda a mano (upsertPlanVolume); el motor '
  '(seed_microcycle_plan_volume / fillFotoGridCore) nunca reescribe filas con '
  'is_manual_override=true, ni siquiera en modo overwrite.';

-- Actualiza el RPC seed_microcycle_plan_volume para respetar la marca: en modo
-- overwrite, las filas is_manual_override=true quedan excluidas del "case"
-- (se preservan intactas); en fill-empty el comportamiento no cambia (ya
-- respetaba valores no nulos).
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
      -- overwrite: take the freshly computed value unconditionally, UNLESS
      -- the coach marked this row as a manual override — then it is preserved.
      -- fill-empty (default): keep any existing non-null coach value.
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
    -- fill-empty only touches rows missing a seeded column; overwrite touches
    -- all EXCEPT rows the coach marked as manual override.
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

grant execute on function public.seed_microcycle_plan_volume(uuid, uuid, jsonb, boolean)
  to authenticated, service_role;
