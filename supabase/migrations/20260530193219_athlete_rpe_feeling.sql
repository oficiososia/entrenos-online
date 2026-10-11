-- Reconstructed from supabase_migrations.schema_migrations (orphan)
-- Campos estructurados de feedback subjetivo
alter table public.workout_assignments
  add column if not exists athlete_rpe     smallint,
  add column if not exists athlete_feeling text;

alter table public.workout_assignments
  drop constraint if exists workout_assignments_rpe_chk;
alter table public.workout_assignments
  add constraint workout_assignments_rpe_chk
    check (athlete_rpe is null or (athlete_rpe between 0 and 10));

alter table public.workout_assignments
  drop constraint if exists workout_assignments_feeling_chk;
alter table public.workout_assignments
  add constraint workout_assignments_feeling_chk
    check (athlete_feeling is null or athlete_feeling in
      ('very_bad','bad','normal','good','very_good'));

-- Reemplaza la RPC con dos parametros opcionales adicionales (rpe + feeling).
drop function if exists public.athlete_log_assignment(uuid, text, text);

create or replace function public.athlete_log_assignment(
  p_assignment_id uuid,
  p_status        text,
  p_feedback      text,
  p_rpe           smallint default null,
  p_feeling       text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if p_status is not null and p_status not in ('planned','completed','skipped') then
    raise exception 'estado invalido: %', p_status;
  end if;
  if p_rpe is not null and (p_rpe < 0 or p_rpe > 10) then
    raise exception 'rpe invalido: %', p_rpe;
  end if;
  if p_feeling is not null and p_feeling not in
    ('very_bad','bad','normal','good','very_good') then
    raise exception 'feeling invalido: %', p_feeling;
  end if;

  update public.workout_assignments wa
  set status           = coalesce(p_status, wa.status),
      athlete_feedback = coalesce(p_feedback, wa.athlete_feedback),
      athlete_rpe      = coalesce(p_rpe, wa.athlete_rpe),
      athlete_feeling  = coalesce(p_feeling, wa.athlete_feeling)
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

revoke execute on function public.athlete_log_assignment(uuid, text, text, smallint, text) from public;
grant execute on function public.athlete_log_assignment(uuid, text, text, smallint, text) to authenticated;
