-- ============================================================================
-- PROPUESTA — NO APLICADA (auditoría de seguridad 13-dic-2026, B3)
--
-- `group_slot_overrides_coach` solo miraba el ATLETA: un entrenador podía
-- apuntar un override de su atleta contra el `slot_id` de un plan de grupo
-- AJENO. Sin efecto real (nadie lee ese override desde el otro plan), pero es
-- un oráculo de existencia por la FK y una fila que no debería poder existir.
--
-- Arreglo: el WITH CHECK exige también que el hueco sea de un plan que él
-- gestiona (`fn_periodization_managed_by_coach`, la misma función que la
-- política de `group_plan_slots`). El USING no cambia: leer y borrar lo suyo
-- sigue igual, también las filas viejas (si alguna apuntara a un hueco ajeno,
-- se puede borrar pero no reescribir).
--
-- Antes de aplicar, comprobar que no hay filas que lo incumplan:
--   select o.id from public.group_slot_overrides o
--     join public.group_plan_slots s on s.id = o.slot_id
--    where not exists (
--      select 1 from public.periodizations p
--        left join public.athletes a on a.id = p.athlete_id
--        left join public.athlete_groups g on g.id = p.group_id
--       where p.id = s.periodization_id
--         and (a.coach_id = (select coach_id from public.athletes where id = o.athlete_id)
--              or g.coach_id = (select coach_id from public.athletes where id = o.athlete_id)));
--
-- Deshacer: REVERTIR_NO_APLICADA_group_slot_overrides_slot_propio.sql
-- Test: lib/grupos/migracion-overrides-slot-propio.test.ts (PGlite).
-- ============================================================================

begin;

drop policy if exists group_slot_overrides_coach on public.group_slot_overrides;
create policy group_slot_overrides_coach on public.group_slot_overrides
  for all
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (
    public.fn_athlete_managed_by_coach(athlete_id)
    and exists (
      select 1
      from public.group_plan_slots s
      where s.id = slot_id
        and public.fn_periodization_managed_by_coach(s.periodization_id)
    )
  );

commit;
