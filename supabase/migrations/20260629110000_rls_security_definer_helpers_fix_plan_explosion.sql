-- Las RLS de workout_sessions y de las tablas de microciclo usaban EXISTS que
-- cruzan tablas TAMBIEN protegidas por RLS -> el planner expande politicas en
-- cascada (162 subplans) -> planning lento -> timeouts 57014 bajo carga.
-- Solucion: encapsular el chequeo en funciones SECURITY DEFINER (saltan la RLS
-- interna, devuelven solo un booleano filtrado por auth.uid()). Plan pequeno.
-- (Aplicada en remoto via MCP el 2026-06-29; este fichero la versiona.)

create or replace function public.fn_session_visible_to_athlete(p_session_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from workout_assignments wa
      join microcycles mc on mc.id = wa.microcycle_id
      join mesocycles m on m.id = mc.mesocycle_id
      join periodizations p on p.id = m.periodization_id
      join athletes a on a.id = p.athlete_id
    where wa.session_id = p_session_id and a.user_id = (select auth.uid())
  );
$$;

create or replace function public.fn_microcycle_owned_by_athlete(p_mc_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = p_mc_id and a.user_id = (select auth.uid())
  );
$$;

create or replace function public.fn_microcycle_managed_by_coach(p_mc_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from microcycles mc
      join mesocycles meso on meso.id = mc.mesocycle_id
      join periodizations p on p.id = meso.periodization_id
      join athletes a on a.id = p.athlete_id
    where mc.id = p_mc_id and a.coach_id = (select auth.uid())
  );
$$;

grant execute on function public.fn_session_visible_to_athlete(uuid) to authenticated;
grant execute on function public.fn_microcycle_owned_by_athlete(uuid) to authenticated;
grant execute on function public.fn_microcycle_managed_by_coach(uuid) to authenticated;

alter policy workout_sessions_athlete_read on public.workout_sessions
  using (public.fn_session_visible_to_athlete(id));

alter policy mpv_athlete_read on public.microcycle_plan_volume
  using (public.fn_microcycle_owned_by_athlete(microcycle_id));
alter policy mpv_coach_all on public.microcycle_plan_volume
  using (public.fn_microcycle_managed_by_coach(microcycle_id))
  with check (public.fn_microcycle_managed_by_coach(microcycle_id));

alter policy mt_athlete_read on public.microcycle_tests
  using (public.fn_microcycle_owned_by_athlete(microcycle_id));
alter policy mt_coach_all on public.microcycle_tests
  using (public.fn_microcycle_managed_by_coach(microcycle_id))
  with check (public.fn_microcycle_managed_by_coach(microcycle_id));

alter policy mzd_athlete_read on public.microcycle_zone_distribution
  using (public.fn_microcycle_owned_by_athlete(microcycle_id));
alter policy mzd_coach_all on public.microcycle_zone_distribution
  using (public.fn_microcycle_managed_by_coach(microcycle_id))
  with check (public.fn_microcycle_managed_by_coach(microcycle_id));
