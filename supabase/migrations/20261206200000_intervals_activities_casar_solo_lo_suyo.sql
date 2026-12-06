-- M3 de la auditoría de seguridad del 31-oct-2026
-- (docs/specs/seguridad-oct-2026/AUDITORIA.md): un atleta podía casar una
-- actividad SUYA con la sesión (`workout_assignments`) de OTRO atleta. El
-- `WITH CHECK` de `intervals_activities_athlete_all` solo miraba `athlete_id`,
-- no `matched_assignment_id`, y el trigger `*_sincronizar_hecho` (SECURITY
-- DEFINER) marcaba entonces como hecha la sesión ajena y le escribía TSS/ECO.
-- Necesitaba el UUID de la sesión, pero el arreglo es barato.
--
-- Arreglo: igual que `injury_reports` (20261024130000): la sesión casada tiene
-- que ser del mismo dueño (`fn_assignment_owned_by_athlete` para el atleta,
-- `fn_assignment_managed_by_coach` para el entrenador). `null` sigue valiendo
-- (descasar). El emparejado automático no cambia: casa con sesiones del mismo
-- atleta y el WITH CHECK se evalúa sobre la fila que deja el trigger BEFORE.
-- Las escrituras de service_role (cron) no pasan por RLS.
--
-- NO APLICADA: la pega el dueño. Idempotente.

begin;

drop policy if exists intervals_activities_athlete_all on public.intervals_activities;
create policy intervals_activities_athlete_all
  on public.intervals_activities
  for all
  to authenticated
  using (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.user_id = (select auth.uid())
    )
    and (
      intervals_activities.matched_assignment_id is null
      or public.fn_assignment_owned_by_athlete(intervals_activities.matched_assignment_id)
    )
  );

drop policy if exists intervals_activities_coach_all on public.intervals_activities;
create policy intervals_activities_coach_all
  on public.intervals_activities
  for all
  to authenticated
  using (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.coach_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.athletes a
      where a.id = intervals_activities.athlete_id
        and a.coach_id = (select auth.uid())
    )
    and (
      intervals_activities.matched_assignment_id is null
      or public.fn_assignment_managed_by_coach(intervals_activities.matched_assignment_id)
    )
  );

commit;

-- Comprobación tras aplicar (debe devolver las dos políticas con el nuevo WITH CHECK):
-- select policyname, with_check from pg_policies
--  where schemaname = 'public' and tablename = 'intervals_activities';
