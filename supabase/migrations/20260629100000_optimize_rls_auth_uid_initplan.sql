-- Perf: envolver auth.uid() en (select auth.uid()) para que Postgres lo evalue
-- una sola vez (initplan) en lugar de por fila. Misma semantica, evita timeouts
-- 57014 en frio en workout_sessions y las tablas de la "foto".
-- (Aplicada en remoto via MCP el 2026-06-29; este fichero la versiona.)

alter policy mpv_athlete_read on public.microcycle_plan_volume
  using (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_plan_volume.microcycle_id and a.user_id = (select auth.uid())
  ));
alter policy mpv_coach_all on public.microcycle_plan_volume
  using (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_plan_volume.microcycle_id and a.coach_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_plan_volume.microcycle_id and a.coach_id = (select auth.uid())
  ));

alter policy mt_athlete_read on public.microcycle_tests
  using (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_tests.microcycle_id and a.user_id = (select auth.uid())
  ));
alter policy mt_coach_all on public.microcycle_tests
  using (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_tests.microcycle_id and a.coach_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_tests.microcycle_id and a.coach_id = (select auth.uid())
  ));

alter policy mzd_athlete_read on public.microcycle_zone_distribution
  using (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_zone_distribution.microcycle_id and a.user_id = (select auth.uid())
  ));
alter policy mzd_coach_all on public.microcycle_zone_distribution
  using (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_zone_distribution.microcycle_id and a.coach_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = microcycle_zone_distribution.microcycle_id and a.coach_id = (select auth.uid())
  ));

alter policy workout_sessions_athlete_read on public.workout_sessions
  using (exists (
    select 1 from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles m on m.id = mc.mesocycle_id
      join periodizations p on p.id = m.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.session_id = workout_sessions.id and a.user_id = (select auth.uid())
  ));
alter policy workout_sessions_read on public.workout_sessions
  using (owner_user_id is null or owner_user_id = (select auth.uid()));
alter policy workout_sessions_owner_delete on public.workout_sessions
  using (owner_user_id = (select auth.uid()));
alter policy workout_sessions_owner_update on public.workout_sessions
  using (owner_user_id = (select auth.uid()))
  with check (owner_user_id = (select auth.uid()));
alter policy workout_sessions_owner_write on public.workout_sessions
  with check (owner_user_id = (select auth.uid()));
