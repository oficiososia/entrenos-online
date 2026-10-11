-- Reconstructed from supabase_migrations.schema_migrations (intermediate version, superseded by 20260530193219)
-- Si p_feedback es null, mantener el feedback existente en lugar de borrarlo.
create or replace function public.athlete_log_assignment(
  p_assignment_id uuid,
  p_status        text,
  p_feedback      text
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if p_status is not null and p_status not in ('planned','completed','skipped') then
    raise exception 'estado invalido: %', p_status;
  end if;

  update public.workout_assignments wa
  set status = coalesce(p_status, wa.status),
      athlete_feedback = coalesce(p_feedback, wa.athlete_feedback)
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
$$;
