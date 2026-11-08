-- N-05 (QA 8-nov): el atleta puede QUITAR el RPE y la sensación que apuntó.
-- `athlete_log_assignment` usa coalesce (null = «no cambies»), así que no hay
-- forma de borrar con ella. Esta función, aparte, pone a null lo que se pida.
-- Misma autorización que aquella. LA APLICA EL DUEÑO en Supabase; hasta
-- entonces «Quitar» da un error claro y el resto del formulario sigue igual.

create or replace function public.athlete_clear_assignment_feedback(
  p_assignment_id uuid,
  p_clear_rpe boolean default false,
  p_clear_feeling boolean default false
) returns void
language plpgsql
security definer
set search_path to 'public', 'pg_catalog'
as $function$
begin
  update public.workout_assignments wa
  set athlete_rpe     = case when p_clear_rpe then null else wa.athlete_rpe end,
      athlete_feeling = case when p_clear_feeling then null else wa.athlete_feeling end
  where wa.id = p_assignment_id
    and exists (
      select 1 from public.microcycles mc
      join public.mesocycles m on m.id = mc.mesocycle_id
      join public.periodizations p on p.id = m.periodization_id
      join public.athletes a on a.id = p.athlete_id
      where mc.id = wa.microcycle_id and a.user_id = auth.uid()
    );

  if not found then
    raise exception 'asignacion no encontrada o sin permiso';
  end if;
end;
$function$;

revoke all on function public.athlete_clear_assignment_feedback(uuid, boolean, boolean) from public, anon;
grant execute on function public.athlete_clear_assignment_feedback(uuid, boolean, boolean) to authenticated;
