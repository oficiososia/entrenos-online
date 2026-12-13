-- ============================================================================
-- REVERTIR — deshace PROPUESTA_NO_APLICADA_group_slot_overrides_slot_propio.sql
-- Vuelve a la política de 20261013200100_plan_del_grupo.sql (solo el atleta).
-- ============================================================================

begin;

drop policy if exists group_slot_overrides_coach on public.group_slot_overrides;
create policy group_slot_overrides_coach on public.group_slot_overrides
  for all
  using (public.fn_athlete_managed_by_coach(athlete_id))
  with check (public.fn_athlete_managed_by_coach(athlete_id));

commit;
