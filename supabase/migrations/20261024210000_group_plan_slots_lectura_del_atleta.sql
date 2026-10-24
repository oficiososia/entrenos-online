-- «Mandar a mi reloj» (24-oct): el ATLETA compone sus entrenos con el mismo
-- compositor que el entrenador (lib/publish/eventos-de-la-semana.ts). Para una
-- fila que viene de un hueco de GRUPO (workout_assignments.group_slot_id), el
-- compositor lee el entreno de referencia del hueco (group_plan_slots.workout_id)
-- para el calentamiento y el resto. Hasta hoy group_plan_slots solo lo leía el
-- entrenador: con el JWT del atleta salía vacío y el entreno se compondría
-- DISTINTO del que manda el entrenador. Mientras esto no esté aplicado, la ruta
-- no manda esas filas (las cuenta como fallidas) en vez de mandarlas cambiadas.
--
-- Solo LECTURA y solo de los huecos de los que cuelga alguna asignación SUYA.
-- Helper SECURITY DEFINER, mismo patrón que fn_session_visible_to_athlete
-- (20260629110000_rls_security_definer_helpers_fix_plan_explosion.sql).

create or replace function public.fn_group_slot_visible_to_athlete(p_slot_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1
    from workout_assignments wa
    join microcycles mc on mc.id = wa.microcycle_id
    join mesocycles m on m.id = mc.mesocycle_id
    join periodizations p on p.id = m.periodization_id
    join athletes a on a.id = p.athlete_id
    where wa.group_slot_id = p_slot_id
      and a.user_id = (select auth.uid())
  );
$$;

revoke all on function public.fn_group_slot_visible_to_athlete(uuid) from public;
grant execute on function public.fn_group_slot_visible_to_athlete(uuid) to authenticated;

drop policy if exists group_plan_slots_athlete_read on public.group_plan_slots;
create policy group_plan_slots_athlete_read on public.group_plan_slots
  for select to authenticated
  using (public.fn_group_slot_visible_to_athlete(id));
